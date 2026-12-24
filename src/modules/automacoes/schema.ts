import { z } from "zod";
import { CONTACT_STATUS, STATUS_LABEL, type ContactStatus } from "../crm/schema";

/** Mensagens automáticas sem IA: um gatilho e o que fazer. Só assuntos administrativos. */
export const RULE_KIND = ["agendamento", "status", "etiqueta", "sem_resposta", "palavra", "primeira"] as const;
export type RuleKind = (typeof RULE_KIND)[number];
export const RULE_KIND_LABEL: Record<RuleKind, string> = {
  agendamento: "Um horário da agenda muda",
  status: "O contato muda de situação",
  etiqueta: "O contato ganha uma etiqueta",
  sem_resposta: "O contato para de responder",
  palavra: "O contato escreve uma palavra",
  primeira: "O contato manda a primeira mensagem",
};

export const ON_APPOINTMENT = ["marcado", "cancelado", "faltou", "concluido"] as const;
export type OnAppointment = (typeof ON_APPOINTMENT)[number];
export const ON_APPOINTMENT_LABEL: Record<OnAppointment, string> = {
  marcado: "Foi marcado",
  cancelado: "Foi cancelado",
  faltou: "A pessoa faltou",
  concluido: "Foi concluído",
};

/** Mesmo limite do banco (migração 0014). */
export const RULE_MAX = 20;

export type Rule = {
  id: string;
  name: string;
  active: boolean;
  kind: RuleKind;
  keywords: string[];
  new_only: boolean;
  tag_id: string | null;
  label_id: string | null;
  wait_hours: number;
  only_status: ContactStatus | null;
  on_status: ContactStatus | null;
  on_appointment: OnAppointment | null;
  message: string | null;
  add_tag_id: string | null;
  set_status: ContactStatus | null;
  assign_to: string | null;
};
export type RuleDraft = Partial<Omit<Rule, "id" | "active">> & { kind: RuleKind };

/** Modelos prontos: abrem o formulário preenchido. Nada é ligado sem a clínica revisar. */
export const MODELS: Record<string, { about: string; rule: RuleDraft & { name: string } }> = {
  marcou: {
    about: "Avisa o dia e a hora assim que a equipe marca.",
    rule: {
      name: "Horário marcado",
      kind: "agendamento",
      on_appointment: "marcado",
      message:
        "Olá, {nome}! Seu horário na {clinica} ficou marcado para {dia}, às {hora}. Se precisar mudar, é só responder esta mensagem.",
    },
  },
  cancelou: {
    about: "Confirma o cancelamento e oferece outro horário.",
    rule: {
      name: "Horário cancelado",
      kind: "agendamento",
      on_appointment: "cancelado",
      message:
        "Olá, {nome}! Seu horário de {dia}, às {hora}, na {clinica} foi cancelado. Quer escolher outro? É só responder esta mensagem.",
    },
  },
  faltou: {
    about: "Convida quem faltou a remarcar.",
    rule: {
      name: "Faltou ao horário",
      kind: "agendamento",
      on_appointment: "faltou",
      message:
        "Olá, {nome}! Sentimos sua falta no horário de {dia} na {clinica}. Quer marcar outro? É só responder esta mensagem.",
    },
  },
  visita: {
    about: "Agradece depois que o horário é concluído.",
    rule: {
      name: "Depois da visita",
      kind: "agendamento",
      on_appointment: "concluido",
      message:
        "Olá, {nome}! Obrigado por vir à {clinica}. Se precisar de recibo ou quiser marcar o próximo horário, é só responder esta mensagem.",
    },
  },
  situacao: {
    about: "Avisa quem passa para Em atendimento, inclusive quem acabou de escrever pela primeira vez.",
    rule: {
      name: "Em atendimento",
      kind: "status",
      on_status: "em_atendimento",
      message: "Olá, {nome}! A equipe da {clinica} já está cuidando do seu pedido e continua a conversa por aqui.",
    },
  },
  etiqueta: {
    about: "Chama para o retorno quem recebe a etiqueta escolhida.",
    rule: {
      name: "Hora do retorno",
      kind: "etiqueta",
      message:
        "Olá, {nome}! Aqui é da {clinica}. Está na hora de marcar o seu retorno. Responda esta mensagem para escolher um horário. Para não receber mais avisos, responda SAIR.",
    },
  },
  silencio: {
    about: "Retoma a conversa depois de um dia sem resposta.",
    rule: {
      name: "Parou de responder",
      kind: "sem_resposta",
      wait_hours: 24,
      message: "Olá, {nome}! Ainda quer continuar o seu atendimento na {clinica}? É só responder esta mensagem.",
    },
  },
  primeira: {
    about: "Recebe quem escreve pela primeira vez.",
    rule: {
      name: "Boas-vindas",
      kind: "primeira",
      new_only: true,
      message: "Olá, {nome}! Recebemos sua mensagem. A equipe da {clinica} responde em breve.",
    },
  },
  palavra: {
    about: "Responde sozinha a perguntas como endereço ou convênios.",
    rule: { name: "Endereço", kind: "palavra", keywords: ["endereço", "onde fica", "localização"] },
  },
};

const uuid = z.string().uuid();
const opt = <T extends z.ZodTypeAny>(t: T) =>
  z
    .string()
    .transform((v) => (v === "" ? null : v))
    .pipe(t.nullable());

/** Campos trocados pelo nome de verdade na hora do envio. {dia} e {hora} só existem quando há um horário. */
function unknownField(message: string, kind: RuleKind | "lembrete"): string | null {
  const known = kind === "agendamento" || kind === "lembrete" ? ["nome", "clinica", "dia", "hora"] : ["nome", "clinica"];
  const bad = [...message.matchAll(/\{([^{}]*)\}/g)].find((m) => !known.includes(m[1]));
  if (!bad) return null;
  return ["dia", "hora"].includes(bad[1])
    ? `{${bad[1]}} só funciona quando o gatilho é um horário da agenda.`
    : `Não conheço o campo {${bad[1]}}. Use ${known.map((k) => `{${k}}`).join(", ")}.`;
}

const ruleInput = z
  .object({
    name: z.string().trim().min(2, "Dê um nome à automação.").max(80, "Use até 80 caracteres no nome."),
    active: z.boolean(),
    kind: z.enum(RULE_KIND, { message: "Escolha quando a automação começa." }),
    keywords: z.string().transform((v) => [
      ...new Set(
        v
          .split(/[,\n;]/)
          .map((k) => k.trim())
          .filter(Boolean),
      ),
    ]),
    new_only: z.boolean(),
    label: z.string().regex(/^((wa:)?[0-9a-f-]{36})?$/i, "Etiqueta inválida."),
    wait_hours: z.coerce.number().int().min(1, "Espere pelo menos 1 hora.").max(168, "Espere no máximo 168 horas (7 dias)."),
    only_status: opt(z.enum(CONTACT_STATUS)),
    on_status: opt(z.enum(CONTACT_STATUS)),
    on_appointment: opt(z.enum(ON_APPOINTMENT)),
    message: opt(z.string().trim().max(1000, "Use até 1.000 caracteres na mensagem.")).transform((v) => v || null),
    add_tag_id: opt(uuid),
    set_status: opt(z.enum(CONTACT_STATUS)),
    assign_to: opt(uuid),
  })
  .superRefine((v, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    if (v.kind === "palavra") {
      if (!v.keywords.length) fail("Escreva pelo menos uma palavra.");
      if (v.keywords.length > 20) fail("Use até 20 palavras.");
      if (v.keywords.some((k) => k.length > 60)) fail("Cada palavra ou frase pode ter até 60 caracteres.");
      if (v.keywords.some((k) => !/[\p{L}\p{N}]/u.test(k))) fail("Cada palavra precisa ter letras ou números.");
    }
    if (v.kind === "etiqueta" && !v.label) fail("Escolha a etiqueta.");
    if (v.kind === "status" && !v.on_status) fail("Escolha a situação do contato.");
    if (v.kind === "status" && v.on_status === v.set_status) fail("O contato já vai estar nessa situação. Escolha outra ou deixe sem mudar.");
    if (v.kind === "agendamento" && !v.on_appointment) fail("Escolha o que acontece com o horário.");
    if (!v.message && !v.add_tag_id && !v.set_status && !v.assign_to) fail("Escreva a mensagem ou escolha outra ação.");
    const bad = v.message && unknownField(v.message, v.kind);
    if (bad) fail(bad);
  })
  // Só vai para o banco o que vale para o gatilho escolhido.
  .transform(({ label, ...v }) => ({
    ...v,
    keywords: v.kind === "palavra" ? v.keywords : [],
    new_only: v.kind === "primeira" ? v.new_only : true,
    tag_id: v.kind === "etiqueta" && !label.startsWith("wa:") ? label : null,
    label_id: v.kind === "etiqueta" && label.startsWith("wa:") ? label.slice(3) : null,
    only_status: v.kind === "sem_resposta" ? v.only_status : null,
    on_status: v.kind === "status" ? v.on_status : null,
    on_appointment: v.kind === "agendamento" ? v.on_appointment : null,
  }));

export function readRuleForm(form: FormData) {
  const str = (k: string) => String(form.get(k) ?? "");
  return ruleInput.safeParse({
    name: str("name"),
    active: form.get("active") === "on",
    kind: str("kind"),
    keywords: str("keywords"),
    new_only: str("new_only") !== "nao",
    label: str("label"),
    wait_hours: str("wait_hours") || "24",
    only_status: str("only_status"),
    on_status: str("on_status"),
    on_appointment: str("on_appointment"),
    message: str("message"),
    add_tag_id: str("add_tag_id"),
    set_status: str("set_status"),
    assign_to: str("assign_to"),
  });
}

export const reminderForm = z
  .object({
    reminder_enabled: z.boolean(),
    reminder_hour: z.coerce.number().int().min(8, "Escolha entre 8h e 19h.").max(19, "Escolha entre 8h e 19h."),
    reminder_text: z.string().trim().min(10, "Escreva o lembrete.").max(1000, "Use até 1.000 caracteres."),
  })
  .superRefine((v, ctx) => {
    const bad = unknownField(v.reminder_text, "lembrete");
    if (bad) ctx.addIssue({ code: z.ZodIssueCode.custom, message: bad });
  });

/** "Quando…" em uma frase, para a lista. `label`: nome da etiqueta, ou null se ela foi apagada. */
export function ruleWhen(r: Rule, label: string | null): string {
  switch (r.kind) {
    case "agendamento":
      return {
        marcado: "Quando um horário é marcado",
        cancelado: "Quando um horário é cancelado",
        faltou: "Quando a pessoa falta ao horário",
        concluido: "Quando o horário é concluído",
      }[r.on_appointment ?? "marcado"];
    case "status":
      return `Quando o contato passa para ${STATUS_LABEL[r.on_status ?? "novo"]}`;
    case "etiqueta":
      return label ? `Quando o contato ganha a etiqueta ${label}` : "A etiqueta desta automação foi apagada";
    case "sem_resposta":
      return `Depois de ${r.wait_hours === 1 ? "1 hora" : `${r.wait_hours} horas`} sem resposta${r.only_status ? `, só em ${STATUS_LABEL[r.only_status]}` : ""}`;
    case "palavra":
      return `Quando escrevem ${r.keywords.map((k) => `“${k}”`).join(", ")}`;
    case "primeira":
      return r.new_only ? "Quando alguém escreve pela primeira vez" : "Na primeira mensagem de cada conversa";
  }
}
