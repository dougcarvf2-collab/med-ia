import { z } from "zod";
import { CONTACT_STATUS } from "../crm/schema";

/**
 * Campanhas: disparo de uma mensagem para um grupo de contatos. Pela API oficial, só modelo aprovado
 * pela Meta; pelo WhatsApp Web, texto livre.
 * Só assuntos administrativos (lembretes, avisos, retorno, horários). Nunca orientação clínica.
 */
export const CAMPAIGN_STATUS = ["rascunho", "agendada", "enviando", "concluida", "cancelada"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUS)[number];
export const CAMPAIGN_STATUS_LABEL: Record<CampaignStatus, string> = {
  rascunho: "Rascunho",
  agendada: "Agendada",
  enviando: "Enviando",
  concluida: "Concluída",
  cancelada: "Cancelada",
};
export const CAMPAIGN_STATUS_TONE: Record<CampaignStatus, string> = {
  rascunho: "",
  agendada: "in",
  enviando: "wa",
  concluida: "ok",
  cancelada: "er",
};
export const RECIPIENT_LABEL: Record<string, string> = {
  pendente: "Na fila",
  enviada: "Enviada",
  falhou: "Falhou",
  ignorada: "Ignorada",
};

export type Audience = { statuses?: (typeof CONTACT_STATUS)[number][]; tagIds?: string[]; labelIds?: string[] };

/** Lote por execução: cabe com folga no tempo de uma função da Vercel. */
export const BATCH_SIZE = 50;

/** Primeiro nome para o {{1}} do modelo ("Dra. Ana Souza" → "Ana"). */
export function firstName(full: string): string {
  const parts = full.trim().split(/\s+/);
  // Nome provisório de quem chegou sem nome ("WhatsApp 1234"): não serve para cumprimentar.
  if (/^WhatsApp \d{4}$/.test(full.trim())) return "";
  return parts.find((p) => !p.endsWith(".")) ?? parts[0] ?? "";
}

/** Texto como o contato vai ver (prévia e histórico da conversa). */
export function renderBody(body: string, name: string, usesName: boolean): string {
  return usesName ? body.replaceAll("{{1}}", firstName(name) || "tudo bem") : body;
}

/**
 * Respostas que significam "não quero mais receber". Comparação sem acento e sem pontuação.
 * "Cancelar" fica de fora: quase sempre é sobre a consulta.
 */
export function isOptOutReply(text: string): boolean {
  const t = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return ["sair", "parar", "pare", "descadastrar", "nao quero receber", "stop"].includes(t);
}

const uuid = z.string().uuid();

export const campaignInput = z
  .object({
    name: z.string().trim().min(2, "Dê um nome à campanha.").max(120),
    templateName: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_]+$/, "Nome do modelo: só letras minúsculas, números e _ (igual ao cadastrado na Meta).")
      .max(512)
      .nullable(),
    templateLang: z
      .string()
      .regex(/^[a-z]{2}(_[A-Z]{2})?$/, "Idioma inválido.")
      .default("pt_BR"),
    bodyPreview: z.string().trim().min(1, "Escreva o texto do modelo.").max(1024),
    usesName: z.boolean(),
    statuses: z.array(z.enum(CONTACT_STATUS)).default([]),
    tagIds: z.array(uuid).default([]),
    labelIds: z.array(uuid).default([]),
    dayOnly: z.boolean(),
    scheduleDay: z.string().optional(),
    scheduleTime: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.usesName && !v.bodyPreview.includes("{{1}}")) {
      ctx.addIssue({ code: "custom", message: "O texto precisa ter {{1}} onde entra o nome, ou desmarque o nome." });
    }
    if (!v.usesName && v.bodyPreview.includes("{{")) {
      ctx.addIssue({ code: "custom", message: 'Marque "Usar o nome" se o modelo tiver {{1}}.' });
    }
    if ((v.scheduleDay && !v.scheduleTime) || (!v.scheduleDay && v.scheduleTime)) {
      ctx.addIssue({ code: "custom", message: "Para agendar, informe data e hora." });
    }
  })
  .transform((v) => {
    const scheduledAt =
      v.scheduleDay && v.scheduleTime ? new Date(`${v.scheduleDay}T${v.scheduleTime}:00-03:00`).toISOString() : null;
    const audience: Audience = {};
    if (v.statuses.length) audience.statuses = v.statuses;
    if (v.tagIds.length) audience.tagIds = v.tagIds;
    if (v.labelIds.length) audience.labelIds = v.labelIds;
    return { ...v, scheduledAt, audience };
  })
  .refine((v) => !v.scheduledAt || !Number.isNaN(Date.parse(v.scheduledAt)), "Data ou hora inválida.")
  .refine((v) => !v.scheduledAt || Date.parse(v.scheduledAt) > Date.now() - 60_000, "A data do agendamento já passou.");

export function readCampaignForm(form: FormData, channel: "cloud" | "web" = "cloud") {
  const str = (k: string) => String(form.get(k) ?? "");
  return campaignInput.safeParse({
    name: str("name"),
    templateName: channel === "web" ? null : str("templateName"),
    templateLang: str("templateLang") || "pt_BR",
    bodyPreview: str("bodyPreview"),
    usesName: form.get("usesName") === "on",
    statuses: form.getAll("statuses").map(String),
    tagIds: form.getAll("tagIds").map(String),
    labelIds: channel === "web" ? form.getAll("labelIds").map(String) : [],
    dayOnly: channel !== "web" || form.get("dayOnly") === "on",
    scheduleDay: str("scheduleDay") || undefined,
    scheduleTime: str("scheduleTime") || undefined,
  });
}

export function audienceOf(raw: unknown): Audience {
  const a = (raw ?? {}) as Audience;
  return {
    statuses: Array.isArray(a.statuses)
      ? a.statuses.filter((s) => (CONTACT_STATUS as readonly string[]).includes(s))
      : [],
    tagIds: Array.isArray(a.tagIds) ? a.tagIds.filter((t) => uuid.safeParse(t).success) : [],
    ...(Array.isArray(a.labelIds) && a.labelIds.length
      ? { labelIds: a.labelIds.filter((t) => uuid.safeParse(t).success) }
      : {}),
  };
}
