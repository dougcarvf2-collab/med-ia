import type { Contact, Label, LabelAssociation, LIDMapping } from "@whiskeysockets/baileys";
import { isPerson, phoneOfUser, plain } from "./messages.ts";
import type { SyncLabel } from "./types.ts";

type Saved = { labels: Record<string, string>; chats: Record<string, string[]>; names: Record<string, string>; dirty: boolean };

/** Sem tipo, 0: etiqueta do Business. 3 favoritos, 4 e 5: criadas pela pessoa ou sugeridas pelo WhatsApp. O resto é automático. */
const KINDS = [0, 3, 4, 5];
/** Limites do site (labelsInput em src/modules/whatsapp/labels.ts). */
const MAX_LABELS = 200;
const MAX_PEOPLE = 10_000;

/** Etiquetas (WhatsApp Business) e listas (WhatsApp comum) do celular, com quem está em cada uma. */
export class LabelBook {
  private labels = new Map<string, string>();
  private chats = new Map<string, Set<string>>();
  private names = new Map<string, string>();
  /** Há mudança que o site ainda não confirmou. */
  dirty = false;
  /** Conversas etiquetadas sem telefone conhecido na última foto. */
  unresolved = 0;

  restore(s: Saved) {
    this.labels = new Map(Object.entries(s.labels));
    this.chats = new Map(Object.entries(s.chats).map(([k, v]) => [k, new Set(v)]));
    this.names = new Map(Object.entries(s.names));
    this.dirty = s.dirty;
  }
  /** Para guardar: só os nomes de quem está etiquetado, não a agenda inteira do celular. */
  save(): Saved {
    const used = new Set([...this.chats.values()].flatMap((c) => [...c]));
    return {
      labels: Object.fromEntries(this.labels),
      chats: Object.fromEntries([...this.chats].map(([k, v]) => [k, [...v]])),
      names: Object.fromEntries([...this.names].filter(([jid]) => used.has(jid))),
      dirty: this.dirty,
    };
  }

  edit(l: Label) {
    if (l.deleted) {
      this.labels.delete(l.id);
      this.chats.delete(l.id);
    } else if (!KINDS.includes(l.type ?? 0) || l.isActive === false || !l.name?.trim()) {
      this.labels.delete(l.id);
    } else {
      this.labels.set(l.id, l.name.trim().slice(0, 100));
    }
    this.dirty = true;
  }
  associate(type: "add" | "remove", a: LabelAssociation) {
    // Etiqueta em uma mensagem solta não diz nada sobre a pessoa.
    if (a.type !== "label_jid" || !isPerson(a.chatId)) return false;
    const chats = this.chats.get(a.labelId) ?? new Set();
    this.chats.set(a.labelId, chats);
    if (type === "add") chats.add(plain(a.chatId));
    else chats.delete(plain(a.chatId));
    this.dirty = true;
    return true;
  }
  /** Nome salvo na agenda do celular. Devolve se mudou o nome de alguém etiquetado. */
  contact(c: Partial<Contact>) {
    if (!c.name) return false;
    let used = false;
    for (const jid of [c.id, c.lid, c.phoneNumber]) {
      if (!isPerson(jid) || this.names.get(plain(jid)) === c.name) continue;
      this.names.set(plain(jid), c.name);
      used ||= [...this.chats.values()].some((s) => s.has(plain(jid)));
    }
    if (used) this.dirty = true;
    return used;
  }

  /** Nome na agenda do celular, se já chegou nesta conexão. */
  nameOf = (jid: string | null | undefined) => (jid ? this.names.get(plain(jid)) : undefined);

  /** Foto completa para o site. O WhatsApp às vezes identifica a conversa por um código interno (@lid). */
  async snapshot(resolve: (lids: string[]) => Promise<LIDMapping[] | null>): Promise<SyncLabel[]> {
    const shown = [...this.labels].slice(0, MAX_LABELS);
    const lids = new Set(shown.flatMap(([id]) => [...(this.chats.get(id) ?? [])].filter((j) => j.endsWith("@lid"))));
    const found = new Map((lids.size ? await resolve([...lids]) : null)?.map((m) => [plain(m.lid), m.pn]));
    let room = MAX_PEOPLE;
    this.unresolved = 0;
    return shown.map(([id, name]) => {
      const people = new Map<string, string | null>();
      let unresolved = 0;
      for (const jid of this.chats.get(id) ?? []) {
        const pn = jid.endsWith("@lid") ? found.get(jid) : jid;
        const phone = phoneOfUser(pn);
        if (!phone) unresolved++;
        else if (people.has(phone) || room-- > 0) {
          const known = this.names.get(jid) ?? this.names.get(plain(pn!)) ?? people.get(phone);
          people.set(phone, known?.slice(0, 120) ?? null);
        }
      }
      this.unresolved += unresolved;
      return { id, name, unresolved, people: [...people].map(([phone, n]) => ({ phone, name: n })) };
    });
  }
}
