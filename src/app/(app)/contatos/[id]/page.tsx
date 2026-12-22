import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgSession } from "@/core/auth/session";
import { can } from "@/core/permissions";
import { addNote, addTag, deleteContact, removeTag, setContactStatus, updateContact } from "@/modules/crm/actions";
import { getContact, type ContactEvent } from "@/modules/crm/queries";
import { contactAppointments } from "@/modules/agenda/queries";
import { setOptOut } from "@/modules/campanhas/actions";
import { APPT_KIND_LABEL, APPT_STATUS_LABEL, APPT_STATUS_TONE, dayLabel, dayOf, timeOf } from "@/modules/agenda/schema";
import { openConversationFor } from "@/modules/atendimento/queries";
import {
  CONTACT_STATUS,
  SOURCE_LABEL,
  STATUS_LABEL,
  TAG_COLORS,
  formatPhone,
  type ContactStatus,
} from "@/modules/crm/schema";
import { ContactFields, StatusBadge } from "@/modules/crm/ui/contact-fields";
import { Form } from "@/shared/ui/form";
import { Icon } from "@/shared/ui/icons";
import { initials } from "@/shared/ui/shell";

export const metadata: Metadata = { title: "Contato" };

const COLOR_LABEL: Record<(typeof TAG_COLORS)[number], string> = {
  teal: "Verde-petróleo",
  blue: "Azul",
  green: "Verde",
  amber: "Âmbar",
  red: "Vermelho",
  gray: "Cinza",
};

function describe(e: ContactEvent): string {
  const st = (v: unknown) => STATUS_LABEL[v as ContactStatus] ?? String(v);
  switch (e.kind) {
    case "created":
      return `Contato cadastrado (${SOURCE_LABEL[e.meta.source as keyof typeof SOURCE_LABEL] ?? "manual"})`;
    case "status_changed":
      return `Situação: ${st(e.meta.from)} → ${st(e.meta.to)}`;
    case "updated":
      return `Dados alterados: ${((e.meta.fields as string[]) ?? []).join(", ")}`;
    case "tag_added":
      return `Etiqueta adicionada: ${String(e.meta.tag)}`;
    case "tag_removed":
      return `Etiqueta removida: ${String(e.meta.tag)}`;
    case "note":
      return "Anotação";
  }
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function ContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const s = await requireOrgSession("crm:view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await getContact(s.org.id, id);
  if (!data) notFound();
  const { contact: c, tags, events } = data;
  const [conversationId, appts] = await Promise.all([
    openConversationFor(s.org.id, c.id),
    contactAppointments(s.org.id, c.id),
  ]);
  const created = (await searchParams).criado === "1";

  return (
    <>
      <div>
        <Link href="/contatos" className="back">
          <Icon name="left" size={16} /> Contatos
        </Link>
      </div>
      <section className="card head" style={{ alignItems: "center" }}>
        <div className="profile">
          <span className="av lg">{initials(c.name)}</span>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <h1>{c.name}</h1>
            <div className="row" style={{ gap: 8 }}>
              <StatusBadge status={c.status} />
              <span className="mut mono" style={{ fontSize: 13 }}>
                {formatPhone(c.phone)}
              </span>
              {tags.map((t) => (
                <span key={t.id} className="tag" data-c={t.color}>
                  {t.name}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="row" style={{ gap: 8, alignItems: "flex-end" }}>
          <form action={setContactStatus} className="row" style={{ gap: 8, alignItems: "flex-end" }}>
            <input type="hidden" name="id" value={c.id} />
            <label className="field" style={{ minWidth: 170 }}>
              Situação
              <select name="status" defaultValue={c.status}>
                {CONTACT_STATUS.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABEL[st]}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn" type="submit">
              Aplicar
            </button>
          </form>
          <Link className="btn" href={`/agenda/novo?contato=${c.id}`}>
            <Icon name="cal" /> Agendar
          </Link>
          {conversationId ? (
            <Link className="btn" href={`/atendimento?aba=todas&c=${conversationId}`}>
              <Icon name="chat" /> Abrir conversa
            </Link>
          ) : (
            <a className="btn" href={`https://wa.me/${c.phone}`} target="_blank" rel="noopener noreferrer">
              <Icon name="chat" /> WhatsApp
            </a>
          )}
        </div>
      </section>

      {created && (
        <p role="status" className="msg ok">
          Contato cadastrado.
        </p>
      )}

      <div className="detail">
        <div className="stack">
          <section className="card stack">
            <h2>Dados do contato</h2>
            <Form action={updateContact} submit="Salvar alterações">
              <input type="hidden" name="id" value={c.id} />
              <ContactFields v={c} />
            </Form>
          </section>

          {can(s.role, "crm:delete") && (
            <section className="card row danger-zone" style={{ justifyContent: "space-between" }}>
              <div>
                <h2>Excluir contato</h2>
                <p className="mut" style={{ marginTop: 4, fontSize: 13 }}>
                  Apaga o contato, as etiquetas dele e o histórico. Não dá para desfazer.
                </p>
              </div>
              <form action={deleteContact}>
                <input type="hidden" name="id" value={c.id} />
                <button className="btn danger" type="submit">
                  <Icon name="trash" size={16} /> Excluir
                </button>
              </form>
            </section>
          )}
        </div>

        <div className="stack">
          <section className="card stack">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2>Agenda</h2>
              <Link href={`/agenda/novo?contato=${c.id}`} className="btn ghost sm">
                <Icon name="plus" size={16} /> Novo horário
              </Link>
            </div>
            {appts.length === 0 ? (
              <p className="mut">Nenhum horário recente ou futuro.</p>
            ) : (
              <ul className="mini-appts">
                {appts.map((a) => (
                  <li key={a.id}>
                    <Link href={`/agenda?dia=${dayOf(a.starts_at)}`} className="mono small">
                      {dayLabel(dayOf(a.starts_at), { day: "2-digit", month: "2-digit" })} {timeOf(a.starts_at)}
                    </Link>
                    <span className="grow small">{APPT_KIND_LABEL[a.kind]}</span>
                    <span className={`badge ${APPT_STATUS_TONE[a.status]}`}>{APPT_STATUS_LABEL[a.status]}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card row" style={{ justifyContent: "space-between" }}>
            <div>
              <h2>Campanhas</h2>
              <p className="mut small" style={{ marginTop: 4 }}>
                {c.opt_out ? "Pediu para não receber campanhas." : "Pode receber campanhas da clínica."}
              </p>
            </div>
            <form action={setOptOut}>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="optOut" value={c.opt_out ? "false" : "true"} />
              <button className="btn sm" type="submit">
                {c.opt_out ? "Voltar a receber" : "Não enviar campanhas"}
              </button>
            </form>
          </section>

          <section className="card stack">
            <h2>Etiquetas</h2>
            {tags.length ? (
              <div className="row" style={{ gap: 6 }}>
                {tags.map((t) => (
                  <form key={t.id} action={removeTag} className="tag" data-c={t.color}>
                    <input type="hidden" name="contactId" value={c.id} />
                    <input type="hidden" name="tagId" value={t.id} />
                    {t.name}
                    <button type="submit" aria-label={`Tirar etiqueta ${t.name}`}>
                      ×
                    </button>
                  </form>
                ))}
              </div>
            ) : (
              <p className="mut">Sem etiquetas.</p>
            )}
            <Form action={addTag} submit="Adicionar etiqueta" variant="secondary">
              <input type="hidden" name="contactId" value={c.id} />
              <div className="grid2">
                <label className="field">
                  Etiqueta
                  <input name="name" placeholder="Ex.: Retorno, Convênio" maxLength={40} autoComplete="off" />
                </label>
                <label className="field">
                  <span className="lbl">
                    Cor <span className="hint">se for nova</span>
                  </span>
                  <select name="color" defaultValue="teal">
                    {TAG_COLORS.map((col) => (
                      <option key={col} value={col}>
                        {COLOR_LABEL[col]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </Form>
          </section>

          <section className="card stack">
            <h2>Histórico</h2>
            <Form action={addNote} submit="Registrar anotação" variant="secondary">
              <input type="hidden" name="contactId" value={c.id} />
              <label className="field">
                <span className="lbl">
                  Nova anotação <span className="hint">sem dados clínicos</span>
                </span>
                <textarea name="body" maxLength={1000} style={{ minHeight: 64 }} />
              </label>
            </Form>
            <ul className="timeline">
              {events.map((e) => (
                <li key={e.id} className={e.kind === "note" ? "note" : undefined}>
                  <span style={{ fontWeight: 500 }}>{describe(e)}</span>
                  <span className="mut small">
                    {when(e.created_at)}
                    {e.actor ? ` · ${e.actor}` : " · Sistema"}
                  </span>
                  {e.body && <span className="body">{e.body}</span>}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
