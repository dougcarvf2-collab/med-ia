import { z } from "zod";

/** Situações do contato no relacionamento com a clínica (não é dado clínico). */
export const CONTACT_STATUS = ["novo", "em_atendimento", "agendado", "paciente", "inativo"] as const;
export type ContactStatus = (typeof CONTACT_STATUS)[number];

export const STATUS_LABEL: Record<ContactStatus, string> = {
  novo: "Novo",
  em_atendimento: "Em atendimento",
  agendado: "Agendado",
  paciente: "Paciente",
  inativo: "Inativo",
};

export const CONTACT_SOURCE = ["manual", "whatsapp", "site", "indicacao", "outro", "agenda"] as const;
export const SOURCE_LABEL: Record<(typeof CONTACT_SOURCE)[number], string> = {
  manual: "Cadastro manual",
  whatsapp: "WhatsApp",
  site: "Site",
  indicacao: "Indicação",
  outro: "Outro",
  agenda: "Agenda do celular",
};

export const TAG_COLORS = ["teal", "blue", "green", "amber", "red", "gray"] as const;

/**
 * Converte o telefone digitado para o formato guardado no banco: 55 + DDD + número, só dígitos.
 * Aceita "(11) 99999-0000", "11999990000", "+55 11 99999-0000". Devolve null se não for um número válido.
 */
export function normalizePhone(input: string): string | null {
  let d = input.replace(/\D/g, "");
  if (d.startsWith("0") && (d.length === 11 || d.length === 12)) d = d.slice(1); // DDD escrito com zero: 011…
  if (d.length === 10 || d.length === 11) d = "55" + d;
  if (!/^55[1-9][1-9]\d{8,9}$/.test(d)) return null;
  // Celular (9 dígitos) começa com 9.
  if (d.length === 13 && d[4] !== "9") return null;
  return d;
}

/** "5511999990000" → "(11) 99999-0000"; de fora do Brasil, "+14155550100". */
export function formatPhone(stored: string): string {
  if (!/^55\d{10,11}$/.test(stored)) return `+${stored}`;
  const local = stored.slice(2);
  const ddd = local.slice(0, 2);
  const n = local.slice(2);
  if (n.length === 9) return `(${ddd}) ${n.slice(0, 5)}-${n.slice(5)}`;
  if (n.length === 8) return `(${ddd}) ${n.slice(0, 4)}-${n.slice(4)}`;
  return stored;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max} caracteres.`)
    .transform((v) => (v === "" ? null : v))
    .nullable();

export const contactInput = z.object({
  name: z.string().trim().min(2, "Informe o nome (mínimo 2 letras).").max(120, "Nome muito longo."),
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const p = normalizePhone(v);
      if (!p) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Telefone inválido. Use DDD + número, ex.: (11) 99999-0000.",
        });
        return z.NEVER;
      }
      return p;
    }),
  email: optionalText(160).refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "E-mail inválido."),
  status: z.enum(CONTACT_STATUS).default("novo"),
  source: z.enum(CONTACT_SOURCE).default("manual"),
  notes: optionalText(2000),
});
export type ContactInput = z.infer<typeof contactInput>;

/** Lê o formulário de contato. Campos ausentes viram string vazia para a validação acusar. */
export function readContactForm(form: FormData) {
  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  return contactInput.safeParse({
    name: str("name"),
    phone: str("phone"),
    email: str("email"),
    status: str("status") || undefined,
    source: str("source") || undefined,
    notes: str("notes"),
  });
}

/** Etiqueta do MED.IA (id) ou do WhatsApp ("wa:" + id): um filtro só na tela. */
const anyTag = z
  .string()
  .regex(/^(wa:)?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i)
  .optional()
  .catch(undefined);
export const whatsappLabelId = (tag: string | undefined) => (tag?.startsWith("wa:") ? tag.slice(3) : undefined);

export const listFilters = z.object({
  q: z.string().trim().max(80).catch(""),
  status: z.enum(CONTACT_STATUS).optional().catch(undefined),
  tag: anyTag,
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type ListFilters = z.infer<typeof listFilters>;
export const PAGE_SIZE = 25;

/** Texto de busca seguro para o filtro "ilike" do PostgREST (sem curingas nem separadores). */
export function searchTerm(q: string): string {
  return q
    .replace(/[%_*,().\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const boardFilters = z.object({
  q: z.string().trim().max(80).catch(""),
  tag: anyTag,
  source: z.enum(CONTACT_SOURCE).optional().catch(undefined),
});
export type BoardFilters = z.infer<typeof boardFilters>;
/** Máximo de cartões carregados no quadro (o resto aparece filtrando ou na lista). */
export const BOARD_LIMIT = 300;
