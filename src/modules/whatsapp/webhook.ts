import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** Confere a assinatura X-Hub-Signature-256 que a Meta manda em cada webhook. */
export function verifySignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=") || !appSecret) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const got = Buffer.from(header.slice(7), "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export type InboundMessage = {
  phoneNumberId: string;
  waMessageId: string;
  from: string; // wa_id: 55DDDNÚMERO
  name: string | null;
  at: Date;
  kind: "text" | "unsupported";
  body: string;
};
export type StatusUpdate = {
  waMessageId: string;
  status: "sent" | "delivered" | "read" | "failed";
  at: Date;
  error: string | null;
};

const TYPE_LABEL: Record<string, string> = {
  image: "imagem",
  audio: "áudio",
  video: "vídeo",
  document: "documento",
  sticker: "figurinha",
  location: "localização",
  contacts: "contato",
  reaction: "reação",
  interactive: "resposta de botão",
  button: "resposta de botão",
};

const payload = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          field: z.string(),
          value: z
            .object({
              metadata: z.object({ phone_number_id: z.string() }).passthrough(),
              contacts: z
                .array(z.object({ wa_id: z.string(), profile: z.object({ name: z.string() }).partial().optional() }))
                .optional(),
              messages: z
                .array(
                  z
                    .object({
                      id: z.string(),
                      from: z.string(),
                      timestamp: z.string(),
                      type: z.string(),
                      text: z.object({ body: z.string() }).optional(),
                      button: z.object({ text: z.string() }).partial().optional(),
                      interactive: z
                        .object({
                          button_reply: z.object({ title: z.string() }).partial().optional(),
                          list_reply: z.object({ title: z.string() }).partial().optional(),
                        })
                        .partial()
                        .optional(),
                    })
                    .passthrough(),
                )
                .optional(),
              statuses: z
                .array(
                  z
                    .object({
                      id: z.string(),
                      status: z.string(),
                      timestamp: z.string(),
                      errors: z
                        .array(z.object({ title: z.string().optional(), code: z.number().optional() }))
                        .optional(),
                    })
                    .passthrough(),
                )
                .optional(),
            })
            .passthrough(),
        }),
      ),
    }),
  ),
});

const when = (ts: string) => new Date(Number(ts) * 1000);

/** Extrai mensagens recebidas e atualizações de status. Formato desconhecido vira listas vazias. */
export function parseWebhook(body: unknown): { messages: InboundMessage[]; statuses: StatusUpdate[] } {
  const parsed = payload.safeParse(body);
  const messages: InboundMessage[] = [];
  const statuses: StatusUpdate[] = [];
  if (!parsed.success) return { messages, statuses };

  for (const entry of parsed.data.entry) {
    for (const change of entry.changes) {
      if (change.field !== "messages") continue;
      const v = change.value;
      const names = new Map((v.contacts ?? []).map((c) => [c.wa_id, c.profile?.name ?? null]));
      for (const m of v.messages ?? []) {
        const text =
          m.type === "text"
            ? m.text?.body
            : m.type === "button"
              ? m.button?.text
              : m.type === "interactive"
                ? (m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title)
                : undefined;
        messages.push({
          phoneNumberId: v.metadata.phone_number_id,
          waMessageId: m.id,
          from: m.from.replace(/\D/g, ""),
          name: names.get(m.from) ?? null,
          at: when(m.timestamp),
          kind: text ? "text" : "unsupported",
          body: text ? text.slice(0, 4096) : `[${TYPE_LABEL[m.type] ?? m.type} recebido — abra no celular da clínica]`,
        });
      }
      for (const s of v.statuses ?? []) {
        if (!["sent", "delivered", "read", "failed"].includes(s.status)) continue;
        statuses.push({
          waMessageId: s.id,
          status: s.status as StatusUpdate["status"],
          at: when(s.timestamp),
          error: s.errors?.[0] ? `${s.errors[0].code ?? ""} ${s.errors[0].title ?? ""}`.trim() : null,
        });
      }
    }
  }
  return { messages, statuses };
}

/** Janela de atendimento da Meta: resposta livre até 24h depois da última mensagem do paciente. */
export const WINDOW_MS = 24 * 60 * 60 * 1000;
export function windowOpen(lastInboundAt: string | Date | null, now = Date.now()): boolean {
  if (!lastInboundAt) return false;
  return now - new Date(lastInboundAt).getTime() < WINDOW_MS;
}

/** Ordem dos status: um "delivered" atrasado não desfaz um "read". */
const RANK = { received: 0, queued: 1, sent: 2, delivered: 3, read: 4, failed: 5 } as const;
export function statusAdvances(current: keyof typeof RANK, next: keyof typeof RANK): boolean {
  if (next === "failed") return current !== "read" && current !== "delivered";
  return RANK[next] > RANK[current] && current !== "failed";
}

/**
 * O WhatsApp às vezes entrega números de celular brasileiros sem o 9 (55 + DDD + 8 dígitos).
 * Devolve as duas formas para achar o contato já cadastrado.
 */
export function phoneVariants(waId: string): string[] {
  const d = waId.replace(/\D/g, "");
  if (/^55\d{2}9\d{8}$/.test(d)) return [d, d.slice(0, 4) + d.slice(5)];
  if (/^55\d{2}[6-9]\d{7}$/.test(d)) return [d, d.slice(0, 4) + "9" + d.slice(4)];
  return [d];
}
