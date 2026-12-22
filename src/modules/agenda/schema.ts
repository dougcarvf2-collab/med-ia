import { z } from "zod";

/** Agenda administrativa: quando, com quem e situação do horário. Nada clínico. */
export const APPT_STATUS = ["agendado", "confirmado", "concluido", "faltou", "cancelado"] as const;
export type ApptStatus = (typeof APPT_STATUS)[number];
export const APPT_STATUS_LABEL: Record<ApptStatus, string> = {
  agendado: "Aguardando confirmação",
  confirmado: "Confirmado",
  concluido: "Concluído",
  faltou: "Faltou",
  cancelado: "Cancelado",
};
/** Classe do badge do Design System para cada situação. */
export const APPT_STATUS_TONE: Record<ApptStatus, string> = {
  agendado: "wa",
  confirmado: "ok",
  concluido: "",
  faltou: "er",
  cancelado: "",
};

export const APPT_KIND = ["primeira_consulta", "consulta", "retorno", "avaliacao", "outro"] as const;
export type ApptKind = (typeof APPT_KIND)[number];
export const APPT_KIND_LABEL: Record<ApptKind, string> = {
  primeira_consulta: "Primeira consulta",
  consulta: "Consulta",
  retorno: "Retorno",
  avaliacao: "Avaliação",
  outro: "Outro",
};

/** Fuso das clínicas (Brasil, sem horário de verão desde 2019). */
export const TZ = "America/Sao_Paulo";
const OFFSET = "-03:00";

/** Data de hoje no fuso da clínica, "AAAA-MM-DD". */
export function today(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: TZ });
}

export function isDay(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T12:00:00Z"));
}

/** Soma dias a "AAAA-MM-DD". */
export function addDays(day: string, n: number): string {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Segunda-feira da semana do dia. */
export function weekStart(day: string): string {
  const dow = new Date(day + "T12:00:00Z").getUTCDay(); // 0 = domingo
  return addDays(day, dow === 0 ? -6 : 1 - dow);
}

/** Início e fim (exclusivo) de um intervalo de dias, em ISO UTC, no fuso da clínica. */
export function dayRange(from: string, days = 1) {
  return {
    start: new Date(`${from}T00:00:00${OFFSET}`).toISOString(),
    end: new Date(`${addDays(from, days)}T00:00:00${OFFSET}`).toISOString(),
  };
}

/** "14:30" no fuso da clínica. */
export function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
}

/** Dia "AAAA-MM-DD" de um instante, no fuso da clínica. */
export function dayOf(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
}

/** "seg., 22 de dez." */
export function dayLabel(
  day: string,
  opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" },
) {
  return new Date(day + "T12:00:00Z").toLocaleDateString("pt-BR", { timeZone: "UTC", ...opts });
}

export const appointmentInput = z
  .object({
    contactId: z.string().uuid("Escolha o contato."),
    day: z.string().refine(isDay, "Data inválida."),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida."),
    duration: z.coerce.number().int().min(5, "Duração mínima de 5 minutos.").max(480, "Duração máxima de 8 horas."),
    kind: z.enum(APPT_KIND),
    professionalId: z
      .string()
      .transform((v) => (v === "" ? null : v))
      .pipe(z.string().uuid().nullable()),
    notes: z
      .string()
      .trim()
      .max(500, "Use no máximo 500 caracteres.")
      .transform((v) => (v === "" ? null : v)),
  })
  .transform((v) => ({ ...v, startsAt: new Date(`${v.day}T${v.time}:00${OFFSET}`).toISOString() }));

export function readAppointmentForm(form: FormData) {
  const str = (k: string) => String(form.get(k) ?? "");
  return appointmentInput.safeParse({
    contactId: str("contactId"),
    day: str("day"),
    time: str("time"),
    duration: str("duration") || "30",
    kind: str("kind") || "consulta",
    professionalId: str("professionalId"),
    notes: str("notes"),
  });
}
