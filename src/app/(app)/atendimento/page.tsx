import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { requireOrgSession } from "@/core/auth/session";
import { createClient } from "@/infrastructure/supabase/server";
import { STOP_LABEL } from "@/modules/ai-engine/first-contact";
import { toggleAssistant } from "@/modules/ai-engine/actions";
import { SuggestionBox } from "@/modules/ai-engine/suggestion-box";
import { setConversationStatus, takeConversation } from "@/modules/atendimento/actions";
import {
  PAGE,
  TABS,
  TAB_LABEL,
  assistantMarks,
  getConversation,
  inboxCounts,
  listConversations,
  teamMembers,
  type MessageRow,
  type Tab,
} from "@/modules/atendimento/queries";
import { AutoRefresh } from "@/modules/atendimento/ui/auto-refresh";
import { Composer } from "@/modules/atendimento/ui/composer";
import { ScheduledList } from "@/modules/atendimento/ui/scheduled-list";
import { TransferMenu } from "@/modules/atendimento/ui/transfer-menu";
import { MessageList } from "@/modules/atendimento/ui/scroll-bottom";
import { formatPhone } from "@/modules/crm/schema";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { whatsappChannel } from "@/modules/whatsapp/channel";
import { listLabels } from "@/modules/whatsapp/labels";
import { webOnline } from "@/modules/whatsapp/web";
import { WINDOW_MS, windowOpen } from "@/modules/whatsapp/webhook";
import { can } from "@/core/permissions";
import { FilterSelect } from "@/shared/ui/auto-submit";
import { Alert } from "@/shared/ui/alert";
import { Avatar } from "@/shared/ui/avatar";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { cn } from "@/shared/ui/cn";
import { Icon } from "@/shared/ui/icons";
import { SearchInput } from "@/shared/ui/input";
import { EmptyState, FilterChips } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Atendimento" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const TZ = "America/Sao_Paulo";
const hour = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ });
function shortWhen(iso: string) {
  const d = new Date(iso);
  const today = new Date().toLocaleDateString("pt-BR", { timeZone: TZ });
  const day = d.toLocaleDateString("pt-BR", { timeZone: TZ });
  return day === today ? hour(iso) : d.toLocaleDateString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" });
}
const MARK = { sugestao: "Sugestão pronta", atendendo: "Assistente atendendo", equipe: "Precisa da equipe" };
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
      <div className="my-1 self-center rounded-full bg-card px-3 py-1 text-center text-xs text-muted-foreground shadow-xs">
        {m.body} · {hour(m.created_at)}
      </div>
    );
  }
  const out = m.direction === "out";
  return (
    <div
      className={cn(
        "max-w-[min(82%,560px)] rounded-2xl px-3.5 py-2 whitespace-pre-wrap shadow-xs [overflow-wrap:anywhere]",
        out ? "self-end rounded-br-md bg-primary text-primary-foreground" : "self-start rounded-bl-md bg-card",
        m.kind === "unsupported" && "italic",
      )}
    >
      {out && m.ai && (
        <div className="mb-0.5 text-xs font-semibold">
          Assistente virtual{m.sender_id && ` · enviada por ${names.get(m.sender_id) ?? "Equipe"}`}
        </div>
      )}
      {out && m.auto && <div className="mb-0.5 text-xs font-semibold">Automação</div>}
      {out && !m.ai && m.sender_id && <div className="mb-0.5 text-xs font-semibold">{names.get(m.sender_id) ?? "Equipe"}</div>}
      {m.body}
      <div className={cn("mt-0.5 text-right text-[11px]", !out && "text-muted-foreground")}>
        {hour(m.created_at)}
        {out && (
          <span
            className={cn(
              m.status === "failed" && "ml-1 rounded bg-destructive-soft px-1 font-semibold text-destructive",
            )}
            title={m.error ?? undefined}
          >
            {m.status === "failed" ? "" : " · "}
            {STATUS_TXT[m.status] ?? m.status}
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
  // O médico vê só as conversas em que é o responsável: não há fila de pendentes nem troca de responsável.
  const assign = can(s.role, "inbox:assign");
  const tabs = assign ? TABS : (["minhas", "concluidas"] as const);
  const tab: Tab = tabs.find((t) => t === one("aba")) ?? tabs[0];
  const q = (one("q") ?? "").slice(0, 80);
  const show = Math.min(Math.max(Number(one("n")) || PAGE, PAGE), 1000);
  const label = /^[0-9a-f-]{36}$/i.test(one("etiqueta") ?? "") ? one("etiqueta")! : null;
  const cid = /^[0-9a-f-]{36}$/i.test(one("c") ?? "") ? one("c")! : null;

  const db = createAdminClient();
  const [list, counts, wa, members, labels, open] = await Promise.all([
    listConversations(s.org.id, s.userId, tab, q, show, label),
    inboxCounts(s.org.id, s.userId),
    whatsappChannel(db, s.org.id),
    teamMembers(s.org.id),
    listLabels(db, s.org.id),
    cid ? getConversation(s.org.id, cid) : Promise.resolve(null),
  ]);
  const marks = await assistantMarks(list.map((c) => c.id));
  const names = new Map(members.map((m) => [m.id, m.name]));

  // Abrir a conversa zera as não lidas.
  if (open && open.conversation.unread_count > 0) {
    const supabase = await createClient();
    await supabase.from("conversations").update({ unread_count: 0 }).eq("id", open.conversation.id);
  }

  const href = (o: { aba?: Tab; c?: string | null; n?: number }) => {
    const p = new URLSearchParams();
    p.set("aba", o.aba ?? tab);
    if (q) p.set("q", q);
    if (label) p.set("etiqueta", label);
    if (o.c) p.set("c", o.c);
    const n = o.n ?? (o.aba && o.aba !== tab ? PAGE : show);
    if (n > PAGE) p.set("n", String(n));
    return `/atendimento?${p}`;
  };

  const c = open?.conversation;
  const web = wa.channel === "web";
  // A janela de 24h é regra da API oficial; pelo WhatsApp Web a resposta é sempre livre.
  const win = c ? web || windowOpen(c.last_inbound_at) : false;
  const left = c?.last_inbound_at ? Math.max(0, new Date(c.last_inbound_at).getTime() + WINDOW_MS - Date.now()) : 0;

  return (
    <div className="-m-4 flex h-[calc(100dvh-64px)] flex-col sm:m-0 sm:h-[calc(100dvh-112px)] sm:gap-4 lg:min-h-[440px]">
      <h1 className="sr-only">Atendimento</h1>
      <AutoRefresh />
      {!wa.channel && (
        <Alert tone="err" role="status" className="max-sm:m-3">
          O WhatsApp da clínica ainda não está conectado.{" "}
          {can(s.role, "whatsapp:manage") ? (
            <Link href="/configuracoes#whatsapp">Conectar agora</Link>
          ) : (
            "Peça a um administrador para conectar em Configurações."
          )}
        </Alert>
      )}
      {web && !webOnline(wa.web) && (
        <Alert tone="err" role="status" className="max-sm:m-3">
          {wa.web?.mode === "servidor"
            ? "O WhatsApp da clínica está desconectado. As respostas ficam na fila e saem quando a conexão voltar. Veja a situação em Configurações."
            : "O WhatsApp Web da clínica está fechado ou desconectado. As respostas ficam na fila e saem quando ele for aberto no computador com a extensão."}
        </Alert>
      )}
      <Card className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden max-sm:rounded-none max-sm:border-0 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[384px_minmax(0,1fr)]">
        <section
          className={cn("min-h-0 min-w-0 flex-col lg:flex lg:border-r", c ? "hidden" : "flex")}
          aria-label="Conversas"
        >
          <div className="flex flex-col gap-3 border-b p-3">
            <FilterChips
              label="Filas"
              className="flex-wrap gap-1 *:px-2.5"
              items={tabs.map((t) => ({
                href: href({ aba: t }),
                label: TAB_LABEL[t],
                active: t === tab,
                count: t === "concluidas" ? undefined : counts[t],
              }))}
            />
            <form role="search" className="flex flex-col gap-2">
              <input type="hidden" name="aba" value={tab} />
              <SearchInput
                name="q"
                defaultValue={q}
                placeholder="Buscar por nome"
                aria-label="Buscar conversa por nome"
              />
              {labels.length > 0 && (
                <FilterSelect name="etiqueta" defaultValue={label ?? ""} aria-label="Filtrar por etiqueta do WhatsApp">
                  <option value="">Todas as etiquetas do WhatsApp</option>
                  {labels.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </FilterSelect>
              )}
            </form>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
            {list.length === 0 ? (
              <EmptyState icon="inbox" title="Nada por aqui">
                {tab === "pendentes" ? "Nenhuma conversa esperando responsável." : "Nenhuma conversa nesta fila."}
                {label && " Só aparecem conversas com a etiqueta escolhida."}
              </EmptyState>
            ) : (
              list.map((it) => (
                <Link
                  key={it.id}
                  href={href({ c: it.id })}
                  className="flex gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-muted aria-[current=true]:bg-brand-soft"
                  aria-current={it.id === cid ? "true" : undefined}
                >
                  <Avatar name={it.contact.name} className="mt-0.5" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline gap-2">
                      <b className="min-w-0 flex-1 truncate font-semibold">{it.contact.name}</b>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {shortWhen(it.last_message_at)}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate text-[13px]",
                          it.unread_count > 0 ? "font-medium" : "text-muted-foreground",
                        )}
                      >
                        {it.last_preview ?? "—"}
                      </span>
                      {it.unread_count > 0 && (
                        <span className="shrink-0 rounded-full bg-primary px-1.5 text-[11px] leading-4.5 font-semibold text-primary-foreground tabular-nums">
                          {it.unread_count}
                        </span>
                      )}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {marks.has(it.id) && (
                        <span className={cn("font-medium", marks.get(it.id) === "equipe" ? "text-warning" : "text-primary")}>
                          {MARK[marks.get(it.id)!]} ·{" "}
                        </span>
                      )}
                      {it.assignee_id ? `Com ${names.get(it.assignee_id) ?? "alguém"}` : "Sem responsável"}
                    </span>
                  </span>
                </Link>
              ))
            )}
            {list.length === show && show < 1000 && (
              <Link
                href={href({ c: cid, n: show + PAGE })}
                scroll={false}
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "my-1 w-full")}
              >
                Mostrar mais conversas
              </Link>
            )}
          </div>
        </section>

        <section
          className={cn("min-h-0 min-w-0 flex-col bg-muted/60 lg:flex", c ? "flex" : "hidden")}
          aria-label="Conversa"
        >
          {!c ? (
            <EmptyState icon="chats" title="Escolha uma conversa" className="m-auto">
              As mensagens do WhatsApp da clínica aparecem aqui.
            </EmptyState>
          ) : (
            <>
              <header className="flex shrink-0 items-center gap-2 border-b bg-card px-2 py-2 sm:gap-3 sm:px-4 sm:py-3">
                <Link
                  href={href({ c: null })}
                  className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "shrink-0 lg:hidden")}
                  aria-label="Voltar para a lista"
                >
                  <Icon name="left" />
                </Link>
                <Avatar name={c.contact.name} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <Link href={`/contatos/${c.contact.id}`} className="truncate font-semibold hover:text-primary">
                    {c.contact.name}
                  </Link>
                  <span className="truncate text-xs text-muted-foreground tabular-nums">
                    {formatPhone(c.contact.phone)} ·{" "}
                    {c.status === "closed" ? (
                      "Concluída"
                    ) : web ? (
                      "WhatsApp Web"
                    ) : win ? (
                      <span className="text-success">Janela aberta · {Math.ceil(left / 3_600_000)}h restantes</span>
                    ) : (
                      <span className="text-warning">Janela de 24h fechada</span>
                    )}
                  </span>
                </span>
                {assign && c.status === "open" && c.assignee_id !== s.userId && !s.visiting && (
                  <form action={takeConversation} className="max-sm:hidden">
                    <input type="hidden" name="id" value={c.id} />
                    <Button variant="outline" size="sm" type="submit">
                      Assumir
                    </Button>
                  </form>
                )}
                <form action={setConversationStatus}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="status" value={c.status === "open" ? "closed" : "open"} />
                  <Button variant={c.status === "open" ? "default" : "outline"} size="sm" type="submit">
                    <Icon name={c.status === "open" ? "check" : "inbox"} size={16} />
                    <span className="max-sm:sr-only">{c.status === "open" ? "Concluir" : "Reabrir"}</span>
                  </Button>
                </form>
                {((assign && c.status === "open") || can(s.role, "inbox:delete")) && (
                  <TransferMenu
                    key={`opcoes-${c.id}`}
                    id={c.id}
                    name={c.contact.name}
                    deleteBack={can(s.role, "inbox:delete") ? href({ c: null }) : null}
                    canAssign={assign && c.status === "open"}
                    assignee={c.assignee_id}
                    canTake={assign && c.status === "open" && c.assignee_id !== s.userId && !s.visiting}
                    members={members}
                  />
                )}
              </header>
              <MessageList key={`mensagens-${c.id}`} count={open.messages.length}>
                {open.messages.map((m, i) => (
                  <Fragment key={m.id}>
                    {(i === 0 || dayOf(m.created_at) !== dayOf(open.messages[i - 1].created_at)) && (
                      <div className="my-1 self-center text-xs font-medium text-muted-foreground">
                        {dayOf(m.created_at)}
                      </div>
                    )}
                    <Bubble m={m} names={names} />
                  </Fragment>
                ))}
              </MessageList>
              {open.assistant && (
                <div
                  className={cn(
                    "flex max-h-[30%] shrink-0 items-start gap-3 overflow-y-auto border-t bg-brand-soft px-3 py-2.5 text-[13px] leading-5 sm:px-4",
                    // Com o teclado do celular aberto, a sugestão importa mais que o resumo.
                    open.suggestion && "[@media(max-height:560px)]:hidden",
                  )}
                >
                  <p className="min-w-0 flex-1">
                    <strong className="font-semibold">
                      {open.suggestion
                        ? "Assistente virtual:"
                        : open.assistant.state === "parada"
                          ? `Assistente virtual parou${open.assistant.reason ? `: ${STOP_LABEL[open.assistant.reason] ?? open.assistant.reason}` : ""}.`
                          : open.assistant.replies > 0
                            ? "Assistente virtual atendendo."
                            : "Assistente virtual acompanhando."}
                    </strong>{" "}
                    {open.assistant.summary}
                  </p>
                  {c.status === "open" && (
                    <form action={toggleAssistant}>
                      <input type="hidden" name="id" value={c.id} />
                      {open.assistant.reason === "equipe" && <input type="hidden" name="on" value="1" />}
                      <Button
                        variant="outline"
                        size="sm"
                        type="submit"
                        title={
                          open.assistant.reason === "equipe"
                            ? "A assistente volta a atender esta pessoa"
                            : "A assistente não atende mais esta pessoa, até alguém ligar de novo"
                        }
                      >
                        {open.assistant.reason === "equipe" ? "Ligar de novo" : open.assistant.state === "parada" && !open.suggestion ? "Não voltar" : "Parar"}
                      </Button>
                    </form>
                  )}
                </div>
              )}
              {open.suggestion && c.status === "open" && <SuggestionBox key={open.suggestion.id} item={open.suggestion} />}
              <ScheduledList id={c.id} items={open.scheduled} />
              <Composer
                key={`resposta-${c.id}`}
                canSchedule={web}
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
      </Card>
    </div>
  );
}
