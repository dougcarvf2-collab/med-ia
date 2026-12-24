import { normalizeMessageContent, type WAMessage, type WAMessageKey } from "@whiskeysockets/baileys";
import type { OutStatus, SyncMessage } from "./types.ts";

const PHONE = /^[1-9]\d{7,14}$/;
const userOf = (jid: string) => jid.split("@")[0].split(":")[0];

/** Endereço sem o número do aparelho. */
export const plain = (jid: string) => jid.replace(/:\d+@/, "@");

/** Só conversas individuais: grupos, canais, listas e status ficam de fora. */
export const isPerson = (jid: string | null | undefined): jid is string =>
  !!jid && /@(s\.whatsapp\.net|c\.us|lid)$/.test(jid);
export const ignoreJid = (jid: string) => /@(g\.us|broadcast|newsletter)$/.test(jid);

/** Telefone da conversa. O WhatsApp às vezes usa um código interno (@lid) no lugar do número. */
export async function phoneOf(key: WAMessageKey, pnForLid: (lid: string) => Promise<string | null>) {
  const jid = [key.remoteJid, key.remoteJidAlt].find((j) => j && /@(s\.whatsapp\.net|c\.us)$/.test(j));
  const pn = jid ?? (key.remoteJid?.endsWith("@lid") ? await pnForLid(key.remoteJid) : null);
  const phone = pn ? userOf(pn) : "";
  return PHONE.test(phone) ? phone : null;
}
export const phoneOfUser = (id: string | undefined) => {
  const phone = id && !id.endsWith("@lid") ? userOf(id) : "";
  return PHONE.test(phone) ? phone : null;
};

/** 0 erro · 1 na fila · 2 no servidor · 3 entregue · 4 lida · 5 ouvida */
export function statusOf(n: number | null | undefined): OutStatus | null {
  if (n == null || n === 1) return null;
  if (n === 0) return "failed";
  return n >= 4 ? "read" : n === 3 ? "delivered" : "sent";
}

/** Tipo e texto no formato que o site já entende. null: não é mensagem de conversa (reação, edição, aviso interno). */
export function contentOf(message: WAMessage["message"]): { type: string; text: string | null } | null {
  const m = normalizeMessageContent(message);
  if (!m) return null;
  const chat = (text: string | null | undefined) => ({ type: "chat", text: text || null });
  if (m.conversation) return chat(m.conversation);
  if (m.extendedTextMessage) return chat(m.extendedTextMessage.text);
  if (m.buttonsResponseMessage) return chat(m.buttonsResponseMessage.selectedDisplayText);
  if (m.templateButtonReplyMessage) return chat(m.templateButtonReplyMessage.selectedDisplayText);
  if (m.listResponseMessage) return chat(m.listResponseMessage.title);
  if (m.imageMessage) return { type: "image", text: m.imageMessage.caption || null };
  if (m.videoMessage) return { type: "video", text: m.videoMessage.caption || null };
  if (m.ptvMessage) return { type: "video", text: null };
  if (m.audioMessage) return { type: "audio", text: null };
  if (m.documentMessage) return { type: "document", text: m.documentMessage.caption || null };
  if (m.stickerMessage) return { type: "sticker", text: null };
  if (m.locationMessage || m.liveLocationMessage) return { type: "location", text: null };
  if (m.contactMessage) return { type: "vcard", text: null };
  if (m.contactsArrayMessage) return { type: "multi_vcard", text: null };
  return null;
}

export async function toSyncMessage(
  msg: WAMessage,
  pnForLid: (lid: string) => Promise<string | null>,
): Promise<SyncMessage | null> {
  const { key } = msg;
  if (!key.id || !isPerson(key.remoteJid)) return null;
  const content = contentOf(msg.message);
  if (!content) return null;
  const phone = await phoneOf(key, pnForLid);
  if (!phone) return null;
  const fromMe = Boolean(key.fromMe);
  return {
    waId: key.id,
    fromMe,
    phone,
    name: fromMe ? null : msg.pushName || null,
    at: Number(msg.messageTimestamp) || Math.floor(Date.now() / 1000),
    ...content,
    status: fromMe ? (statusOf(msg.status) ?? "sent") : null,
  };
}
