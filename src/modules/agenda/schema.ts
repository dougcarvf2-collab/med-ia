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
    fitIn: z.boolean(),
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
    fitIn: form.get("fitIn") === "on",
  });
}

/* ---------- Horários de cada profissional ---------- */

/** Minutos desde a meia-noite. `weekday`: 1 = segunda. */
export type Period = { start: number; end: number };
export type Hours = Period & { weekday: number };
export const WEEKDAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"] as const;
export const PERIODS = [1, 2] as const;

export const toMin = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const toTime = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
export const weekdayOf = (day: string) => new Date(day + "T12:00:00Z").getUTCDay() || 7;

/** Lê `s{dia}_{período}` e `e{dia}_{período}`. Período vazio é folga. */
export function readHoursForm(form: FormData): { hours: Hours[] } | { error: string } {
  const hours: Hours[] = [];
  for (const [i, name] of WEEKDAYS.entries()) {
    const day: Hours[] = [];
    for (const p of PERIODS) {
      const [a, b] = ["s", "e"].map((k) => String(form.get(`${k}${i + 1}_${p}`) ?? ""));
      if (!a && !b) continue;
      if (![a, b].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return { error: `${name}: preencha o início e o fim.` };
      const [start, end] = [toMin(a), toMin(b)];
      if (end <= start) return { error: `${name}: o fim precisa ser depois do início.` };
      if (day.some((d) => start < d.end && end > d.start)) return { error: `${name}: os dois períodos se misturam.` };
      day.push({ weekday: i + 1, start, end });
    }
    hours.push(...day);
  }
  return { hours };
}

/** Até quatro inícios livres, os mais próximos do horário pedido, em ordem. */
export function freeSlots(open: Period[], busy: Period[], duration: number, wanted: number, from = 0): string[] {
  const free: number[] = [];
  for (const w of open) {
    for (let t = w.start; t + duration <= w.end; t += 15) {
      if (t >= from && !busy.some((b) => t < b.end && t + duration > b.start)) free.push(t);
    }
  }
  return free
    .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))
    .slice(0, 4)
    .sort((a, b) => a - b)
    .map(toTime);
}
