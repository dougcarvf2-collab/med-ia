// Caminhos relativos: o teste roda sem o atalho "@".
import { APPT_KIND_LABEL, APPT_STATUS_LABEL, TZ, type ApptKind, type ApptStatus } from "../../modules/agenda/schema";
import { describeEvent, type EventKind } from "../../modules/crm/events";
import { SOURCE_LABEL, STATUS_LABEL, formatPhone, type ContactStatus } from "../../modules/crm/schema";

export type ContactCopy = {
  clinic: string;
  generatedAt: string;
  contact: {
    name: string;
    phone: string;
    email: string | null;
    status: ContactStatus;
    source: keyof typeof SOURCE_LABEL;
    notes: string | null;
    opt_out: boolean;
    created_at: string;
  };
  tags: string[];
  appointments: { starts_at: string; duration_min: number; kind: ApptKind; status: ApptStatus; notes: string | null }[];
  messages: { created_at: string; direction: "in" | "out"; body: string | null; status: string }[];
  scheduled: { send_at: string; body: string }[];
  events: { created_at: string; kind: EventKind; body: string | null; meta: Record<string, unknown> }[];
  campaigns: { name: string; sent_at: string | null }[];
};

const esc = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: TZ, dateStyle: "short", timeStyle: "short" }) : "";

const table = (head: string[], rows: string[][]) =>
  rows.length
    ? `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`
    : "<p>Nada registrado.</p>";

/** Cópia dos dados de uma pessoa, em uma página que abre em qualquer navegador e pode virar PDF. */
export function contactDocument(d: ContactCopy): string {
  const c = d.contact;
  const facts: [string, string][] = [
    ["Nome", c.name],
    ["Telefone", formatPhone(c.phone)],
    ["E-mail", c.email ?? "Não informado"],
    ["Situação", STATUS_LABEL[c.status]],
    ["Origem", SOURCE_LABEL[c.source]],
    ["Cadastrado em", when(c.created_at)],
    ["Etiquetas", d.tags.join(", ") || "Nenhuma"],
    ["Mensagens de campanha", c.opt_out ? "Pediu para não receber" : "Pode receber"],
    ["Observações administrativas", c.notes ?? "Nenhuma"],
  ];
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cópia dos dados pessoais</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:820px;margin:0 auto;padding:24px;color:#14282b}h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:32px 0 8px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #d5dfe0;padding:6px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#eef4f4;white-space:normal}</style></head><body>
<h1>Cópia dos dados pessoais</h1>
<p>${esc(d.clinic)} · gerada em ${esc(d.generatedAt)} pelo MED.IA. Contém o que está guardado no sistema de atendimento. O prontuário, se houver, fica em outro lugar e é pedido direto à clínica.</p>
<h2>Cadastro</h2>${table(["Dado", "Valor"], facts)}
<h2>Horários</h2>${table(
    ["Data", "Duração", "Tipo", "Situação", "Observação"],
    d.appointments.map((a) => [when(a.starts_at), `${a.duration_min} min`, APPT_KIND_LABEL[a.kind], APPT_STATUS_LABEL[a.status], a.notes ?? ""]),
  )}
<h2>Mensagens</h2>${table(
    ["Data", "De", "Mensagem"],
    d.messages.map((m) => [when(m.created_at), m.direction === "in" ? c.name : d.clinic, `${m.body ?? ""}${m.status === "failed" ? " (não enviada)" : ""}`]),
  )}
<h2>Mensagens agendadas</h2>${table(["Envio", "Mensagem"], d.scheduled.map((s) => [when(s.send_at), s.body]))}
<h2>Campanhas recebidas</h2>${table(["Data", "Campanha"], d.campaigns.map((x) => [when(x.sent_at), x.name]))}
<h2>Histórico do cadastro</h2>${table(
    ["Data", "O que aconteceu"],
    d.events.map((e) => [when(e.created_at), e.body ? `${describeEvent(e)}: ${e.body}` : describeEvent(e)]),
  )}
</body></html>
`;
}
