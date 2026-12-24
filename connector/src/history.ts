import type { Chat, Contact, LIDMapping, WAMessage } from "@whiskeysockets/baileys";
import { contentOf, isPerson, phoneOfUser, plain, statusOf } from "./messages.ts";
import type { SyncChat, SyncMessage } from "./types.ts";

/** Quanto do passado do celular vem para o MED.IA. */
const DAYS = 90;
const MAX_CHATS = 1_000;
const MAX_MESSAGES = 50;
/** Conversa com o assistente do próprio WhatsApp (Meta AI). */
const NOT_PEOPLE = ["13135550002"];

type Set = { chats: Chat[]; contacts: Contact[]; messages: WAMessage[]; lidPnMappings?: LIDMapping[] };
type Past = { unread: number; messages: Map<string, Omit<SyncMessage, "phone">> };

/** Conversas que já estavam no celular. O WhatsApp só manda logo depois da leitura do QR code, em partes. */
export class PastChats {
  private chats = new Map<string, Past>();
  private pushNames = new Map<string, string>();
  private chatNames = new Map<string, string>();
  private phones = new Map<string, string>(); // @lid → telefone

  add(set: Set) {
    for (const m of set.lidPnMappings ?? []) this.phones.set(plain(m.lid), m.pn);
    for (const c of set.contacts) {
      if (c.id && c.notify) this.pushNames.set(plain(c.id), c.notify);
      if (c.id && c.name) this.chatNames.set(plain(c.id), c.name);
    }
    for (const c of set.chats) if (isPerson(c.id)) this.chat(c.id).unread = Math.abs(c.unreadCount ?? 0); // -1: marcada como não lida
    const oldest = Date.now() / 1000 - DAYS * 86_400;
    for (const m of set.messages) {
      const { id, remoteJid, fromMe } = m.key;
      const at = Number(m.messageTimestamp) || 0;
      const content = id && isPerson(remoteJid) && at > oldest ? contentOf(m.message) : null;
      if (!content || !id || !remoteJid) continue;
      if (!fromMe && m.pushName) this.pushNames.set(plain(remoteJid), m.pushName);
      const list = this.chat(remoteJid).messages;
      list.set(`${fromMe ? "o" : "i"}${id}`, {
        waId: id,
        fromMe: Boolean(fromMe),
        name: null,
        at,
        ...content,
        text: content.text?.slice(0, 4000) ?? null,
        status: fromMe ? (statusOf(m.status) ?? "sent") : null,
      });
      if (list.size > MAX_MESSAGES * 2) this.trim(list);
    }
  }
  private chat(jid: string) {
    let c = this.chats.get(plain(jid));
    if (!c) this.chats.set(plain(jid), (c = { unread: 0, messages: new Map() }));
    return c;
  }
  private trim(list: Past["messages"]) {
    const keep = [...list].sort(([, a], [, b]) => a.at - b.at).slice(-MAX_MESSAGES);
    list.clear();
    for (const [k, v] of keep) list.set(k, v);
  }

  /** Entrega o que juntou, da conversa mais recente para a mais antiga, e recomeça vazio. */
  async take(
    ownPhone: string | null,
    resolve: (lids: string[]) => Promise<LIDMapping[] | null>,
    savedName: (jid: string) => string | undefined,
  ): Promise<SyncChat[]> {
    const chats = this.chats;
    this.chats = new Map();
    const lids = [...chats.keys()].filter((j) => j.endsWith("@lid") && !this.phones.has(j));
    for (const m of (lids.length ? await resolve(lids) : null) ?? []) this.phones.set(plain(m.lid), m.pn);

    const out = new Map<string, SyncChat>();
    for (const [jid, c] of chats) {
      if (!c.messages.size) continue;
      const pn = jid.endsWith("@lid") ? this.phones.get(jid) : jid;
      const phone = phoneOfUser(pn);
      if (!pn || !phone || phone === ownPhone || NOT_PEOPLE.includes(phone)) continue;
      // Agenda do celular, título da conversa e, por último, o nome que a pessoa pôs no perfil.
      const names = [savedName, (j: string) => this.chatNames.get(j), (j: string) => this.pushNames.get(j)].flatMap((f) => [f(jid), f(plain(pn))]);
      this.trim(c.messages);
      const same = out.get(phone);
      const messages = [...(same?.messages ?? []), ...c.messages.values()].sort((a, b) => a.at - b.at).slice(-MAX_MESSAGES);
      out.set(phone, {
        phone,
        name: names.find((n) => n?.trim())?.trim().slice(0, 120) ?? same?.name ?? null,
        unread: Math.max(c.unread, same?.unread ?? 0),
        messages,
      });
    }
    const last = (c: SyncChat) => c.messages.at(-1)!.at;
    return [...out.values()].sort((a, b) => last(b) - last(a)).slice(0, MAX_CHATS);
  }
}
