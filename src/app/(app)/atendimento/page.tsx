import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { createClient } from "@/infrastructure/supabase/server";
import { assignConversation, setConversationStatus, takeConversation } from "@/modules/atendimento/actions";
import {
  TABS,
  TAB_LABEL,
  getConversation,
  inboxCounts,
  listConversations,
  teamMembers,
  type MessageRow,
  type Tab,
} from "@/modules/atendimento/queries";
import { AutoRefresh } from "@/modules/atendimento/ui/auto-refresh";
import { Composer } from "@/modules/atendimento/ui/composer";
import { MessageList } from "@/modules/atendimento/ui/scroll-bottom";
import { formatPhone } from "@/modules/crm/schema";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { whatsappChannel } from "@/modules/whatsapp/channel";
import { webOnline } from "@/modules/whatsapp/web";
import { WINDOW_MS, windowOpen } from "@/modules/whatsapp/webhook";
import { can } from "@/core/permissions";
import { Icon } from "@/shared/ui/icons";
import { initials } from "@/shared/ui/shell";

export const metadata: Metadata = { title: "Atendimento" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const TZ = "America/Sao_Paulo";
const hour = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
function shortWhen(iso: string) {
  const d = new Date(iso);
  const today = new Date().toLocaleDateString("pt-BR", { timeZone: TZ });
  const day = d.toLocaleDateString("pt-BR", { timeZone: TZ });
  return day === today ? hour(iso) : d.toLocaleDateString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" });
}
const STATUS_TXT: Record<string, string> = {
  queued: "Enviando",
  sent: "Enviada",
  delivered: "Entregue",
  read: "Lida",
  failed: "Falhou",
};

function Bubble({ m, names }: { m: MessageRow; names: Map<string, string> }) {
  if (m.direction === "system") {
    return (
      <div className="m sys">
        {m.body} · {hour(m.created_at)}
      </div>
    );
  }
  const out = m.direction === "out";
  return (
    <div className={`m ${out ? "mine" : ""} ${m.kind === "unsupported" ? "unsup" : ""}`}>
      {out && m.sender_id && <div className="who">{names.get(m.sender_id) ?? "Equipe"}</div>}
      {m.body}
      <div className="meta">
        {hour(m.created_at)}
        {out && (
          <span className={m.status === "failed" ? "fail" : undefined} title={m.error ?? undefined}>
            {" "}
            · {STATUS_TXT[m.status] ?? m.status}
          </span>
        )}
      </div>
    </div>
  );
}

export default async function InboxPage({ searchParams }: { searchParams: SP }) {
  const s = await requireOrgSession("inbox:view");
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? raw[k][0] : raw[k]);
  const tab: Tab = (TABS as readonly string[]).includes(one("aba") ?? "") ? (one("aba") as Tab) : "pendentes";
  const q = (one("q") ?? "").slice(0, 80);
  const cid = /^[0-9a-f-]{36}$/i.test(one("c") ?? "") ? one("c")! : null;

  const [list, counts, wa, members, open] = await Promise.all([
    listConversations(s.org.id, s.userId, tab, q),
    inboxCounts(s.org.id, s.userId),
    whatsappChannel(createAdminClient(), s.org.id),
    teamMembers(s.org.id),
    cid ? getConversation(s.org.id, cid) : Promise.resolve(null),
  ]);
  const names = new Map(members.map((m) => [m.id, m.name]));

  // Abrir a conversa zera as não lidas.
  if (open && open.conversation.unread_count > 0) {
    const supabase = await createClient();
    await supabase.from("conversations").update({ unread_count: 0 }).eq("id", open.conversation.id);
  }

  const href = (o: { aba?: Tab; c?: string | null }) => {
    const p = new URLSearchParams();
    p.set("aba", o.aba ?? tab);
    if (q) p.set("q", q);
    if (o.c) p.set("c", o.c);
    return `/atendimento?${p}`;
  };

  const c = open?.conversation;
  const web = wa.channel === "web";
  // A janela de 24h é regra da API oficial; pelo WhatsApp Web a resposta é sempre livre.
  const win = c ? web || windowOpen(c.last_inbound_at) : false;
  const left = c?.last_inbound_at ? Math.max(0, new Date(c.last_inbound_at).getTime() + WINDOW_MS - Date.now()) : 0;

  return (
    <>
      <AutoRefresh />
      {!wa.channel && (
        <p className="msg err" role="status">
          O WhatsApp da clínica ainda não está conectado.{" "}
          {can(s.role, "whatsapp:manage") ? (
            <Link href="/configuracoes#whatsapp">Conectar agora</Link>
          ) : (
            "Peça a um administrador para conectar em Configurações."
          )}
        </p>
      )}
      {web && !webOnline(wa.web) && (
        <p className="msg err" role="status">
          O WhatsApp Web da clínica está fechado ou desconectado. As respostas ficam na fila e saem quando ele for
          aberto no computador com a extensão.
        </p>
      )}
      <div className={`inbox card flush ${c ? "chatmode" : ""}`}>
        <section className="ilist" aria-label="Conversas">
          <div
            style={{
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              borderBottom: "1px solid var(--bd)",
            }}
          >
            <nav className="chips" aria-label="Filas">
              {TABS.map((t) => (
                <Link key={t} href={href({ aba: t })} className="chip" aria-current={t === tab}>
                  {TAB_LABEL[t]}
                  {t !== "concluidas" && <b>{counts[t]}</b>}
                </Link>
              ))}
            </nav>
            <form className="search" role="search">
              <input type="hidden" name="aba" value={tab} />
              <Icon name="search" size={16} />
              <input name="q" defaultValue={q} placeholder="Buscar por nome" aria-label="Buscar conversa por nome" />
            </form>
          </div>
          <div className="items">
            {list.length === 0 ? (
              <div className="empty">
                <span className="ico">
                  <Icon name="inbox" size={26} />
                </span>
                <h2>Nada por aqui</h2>
                <p className="mut">
                  {tab === "pendentes" ? "Nenhuma conversa esperando responsável." : "Nenhuma conversa nesta fila."}
                </p>
              </div>
            ) : (
              list.map((it) => (
                <Link
                  key={it.id}
                  href={href({ c: it.id })}
                  className="ci"
                  aria-current={it.id === cid ? "true" : undefined}
                >
                  <span className="av">{initials(it.contact.name)}</span>
                  <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
                      <b className="ell grow">{it.contact.name}</b>
                      <span className="mut small">{shortWhen(it.last_message_at)}</span>
                    </span>
                    <span className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
                      <span className="mut ell grow small">{it.last_preview ?? "—"}</span>
                      {it.unread_count > 0 && <span className="un">{it.unread_count}</span>}
                    </span>
                    <span className="mut small ell">
                      {it.assignee_id ? `Com ${names.get(it.assignee_id) ?? "alguém"}` : "Sem responsável"}
                    </span>
                  </span>
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="chat" aria-label="Conversa">
          {!c ? (
            <div className="empty" style={{ margin: "auto" }}>
              <span className="ico">
                <Icon name="chat" size={26} />
              </span>
              <h2>Escolha uma conversa</h2>
              <p className="mut">As mensagens do WhatsApp da clínica aparecem aqui.</p>
            </div>
          ) : (
            <>
              <header className="chat-h">
                <Link href={href({ c: null })} className="btn ghost icon back-m" aria-label="Voltar para a lista">
                  <Icon name="left" />
                </Link>
                <span className="av">{initials(c.contact.name)}</span>
                <span className="grow" style={{ display: "flex", flexDirection: "column" }}>
                  <Link
                    href={`/contatos/${c.contact.id}`}
                    className="ell"
                    style={{ color: "inherit", textDecoration: "none", fontWeight: 600 }}
                  >
                    {c.contact.name}
                  </Link>
                  <span className="mut small">
                    {formatPhone(c.contact.phone)} ·{" "}
                    {c.status === "closed" ? (
                      "Concluída"
                    ) : web ? (
                      "WhatsApp Web"
                    ) : win ? (
                      <span style={{ color: "var(--ok)" }}>
                        Janela aberta · {Math.ceil(left / 3_600_000)}h restantes
                      </span>
                    ) : (
                      <span style={{ color: "var(--wa)" }}>Janela de 24h fechada</span>
                    )}
                  </span>
                </span>
                {c.status === "open" && (
                  <div className="row" style={{ gap: 8 }}>
                    {c.assignee_id !== s.userId && (
                      <form action={takeConversation}>
                        <input type="hidden" name="id" value={c.id} />
                        <button className="btn sm" type="submit">
                          Assumir
                        </button>
                      </form>
                    )}
                    <form action={assignConversation} className="row hide-sm" style={{ gap: 6, flexWrap: "nowrap" }}>
                      <input type="hidden" name="id" value={c.id} />
                      <select
                        name="assignee"
                        defaultValue={c.assignee_id ?? "none"}
                        aria-label="Transferir para"
                        style={{ height: 32, fontSize: 13, width: 160 }}
                      >
                        <option value="none">Sem responsável</option>
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <button className="btn sm" type="submit">
                        Transferir
                      </button>
                    </form>
                  </div>
                )}
                <form action={setConversationStatus}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="status" value={c.status === "open" ? "closed" : "open"} />
                  <button className={`btn sm ${c.status === "open" ? "primary" : ""}`} type="submit">
                    <Icon name={c.status === "open" ? "check" : "inbox"} size={16} />
                    {c.status === "open" ? "Concluir" : "Reabrir"}
                  </button>
                </form>
              </header>
              <MessageList count={open.messages.length}>
                {open.messages.map((m) => (
                  <Bubble key={m.id} m={m} names={names} />
                ))}
              </MessageList>
              <Composer
                id={c.id}
                disabled={c.status !== "open" || !win || !wa.channel}
                reason={
                  c.status !== "open"
                    ? "Conversa concluída. Reabra para responder."
                    : !wa.channel
                      ? "Conecte o WhatsApp da clínica para responder."
                      : "Passaram 24h da última mensagem do paciente. Pela regra da Meta, só mensagens de modelo aprovadas podem ser enviadas agora (chegam na Etapa 08)."
                }
              />
            </>
          )}
        </section>
      </div>
    </>
  );
}
