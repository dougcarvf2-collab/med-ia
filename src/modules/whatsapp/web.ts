import { createHash, hkdfSync, randomBytes, randomInt } from "node:crypto";
import { z } from "zod";

/**
 * WhatsApp Web pela extensão do Chrome: formato das trocas entre a extensão e o servidor,
 * código de conexão e ritmo das campanhas. Sem acesso a banco aqui.
 */

/** A extensão avisa a cada poucos segundos; sem aviso por este tempo, a clínica está desconectada. */
export const ONLINE_MS = 60_000;
export const PAIR_MINUTES = 10;
/** Por quanto tempo a tela oferece QR code antes de pedir um novo clique. */
export const QR_MINUTES = 5;
/** Uma mensagem de campanha por vez, com intervalo variável e teto diário, para não sobrecarregar o número. */
export const CAMPAIGN_INTERVAL_MS = 30_000;
export const CAMPAIGN_JITTER_MS = 30_000;
export const CAMPAIGN_DAILY_LIMIT = 200;

/** Horário em que campanha com "só de dia" pode sair: das 8h às 20h, em Brasília. */
export function daytime(now: Date): boolean {
  const h = Number(now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }));
  return h >= 8 && h < 20;
}

export const hashSecret = (v: string) => createHash("sha256").update(v, "utf8").digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

/** Senha do conector do servidor, tirada da chave de serviço (mesma conta em connector/src/crypto.ts). */
export const workerToken = (serviceKey: string) =>
  Buffer.from(hkdfSync("sha256", serviceKey, "", "media:whatsapp-conector:v1", 32)).toString("base64url");

// Sem 0/O, 1/I/L: o código é digitado à mão.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const newPairCode = () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
export const showPairCode = (c: string) => `${c.slice(0, 5)}-${c.slice(5)}`;
export const cleanPairCode = (v: unknown) =>
  typeof v === "string"
    ? v
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 20)
    : "";

export type WebConnection = {
  mode: "extensao" | "servidor";
  paired_at: string | null;
  phone: string | null;
  state: "aguardando" | "conectado" | "desconectado" | "numero_diferente" | "numero_em_uso" | "encerrado" | "bloqueado";
  last_seen_at: string | null;
  qr: string | null;
  qr_until: string | null;
};
export function webOnline(c: Pick<WebConnection, "state" | "last_seen_at"> | null, now = Date.now()): boolean {
  return !!c?.last_seen_at && c.state === "conectado" && now - Date.parse(c.last_seen_at) < ONLINE_MS;
}

const phone = z.string().regex(/^[1-9]\d{7,14}$/);
const waId = z.string().regex(/^[A-Za-z0-9._-]{5,120}$/);
const status = z.enum(["sent", "delivered", "read", "failed"]);
/** O PostgreSQL recusa o caractere nulo em texto. */
const text = (max: number) => z.string().transform((v) => v.replaceAll("\u0000", "").slice(0, max));

export const syncInput = z.object({
  state: z.enum(["conectado", "desconectado"]),
  phone: phone.nullish(),
  /** Primeira troca depois de abrir o WhatsApp Web: pede desde quando buscar mensagens perdidas. */
  hello: z.boolean().default(false),
  results: z
    .array(
      z.object({ id: z.number().int().positive(), ok: z.boolean(), waId: waId.nullish(), error: text(200).nullish() }),
    )
    .max(20)
    .default([]),
  messages: z
    .array(
      z.object({
        waId,
        fromMe: z.boolean(),
        phone,
        name: text(120).nullish(),
        at: z.number().int().positive(),
        type: z.string().max(40),
        text: text(4000).nullish(),
        status: status.nullish(),
      }),
    )
    .max(20)
    .default([]),
  statuses: z.array(z.object({ waId, status })).max(100).default([]),
});
export type SyncInput = z.infer<typeof syncInput>;

const MEDIA_LABEL: Record<string, string> = {
  image: "Imagem",
  video: "Vídeo",
  audio: "Áudio",
  ptt: "Áudio",
  document: "Documento",
  sticker: "Figurinha",
  location: "Localização",
  vcard: "Contato",
  multi_vcard: "Contatos",
};

/** Texto que aparece na conversa. Mídia vira aviso com a legenda; o arquivo continua só no WhatsApp. */
export function webBody(m: { type: string; text?: string | null }): { kind: "text" | "unsupported"; body: string } {
  const t = m.text?.trim() ?? "";
  if (m.type === "chat" && t) return { kind: "text", body: t };
  const label = MEDIA_LABEL[m.type] ?? "Mensagem";
  return { kind: "unsupported", body: `[${label}: veja no WhatsApp]${t ? ` ${t}` : ""}` };
}

/** Identificador único por clínica: uma clínica nunca alcança a mensagem de outra. */
export const webMessageId = (orgId: string, fromMe: boolean, id: string) => `web:${orgId}:${fromMe ? "o" : "i"}:${id}`;

/** Relógio adiantado no computador da clínica não pode criar mensagem no futuro. */
export const messageDate = (seconds: number, now = Date.now()) => new Date(Math.min(seconds * 1000, now));
