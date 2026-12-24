import type { Contact, LIDMapping } from "@whiskeysockets/baileys";
import { isPerson, phoneOfUser, plain } from "./messages.ts";
import type { SyncContact } from "./types.ts";

/** Agenda do celular: só quem tem nome salvo. Fica na memória até o site confirmar que gravou. */
export class PhoneBook {
  private names = new Map<string, string>(); // endereço → nome

  /** Devolve se há alguém novo para mandar. */
  add(list: Partial<Contact>[]) {
    let added = false;
    for (const c of list) {
      const name = c.name?.trim().slice(0, 120).trim();
      const jid = [c.phoneNumber, c.id].find((j) => isPerson(j) && !j.endsWith("@lid")) ?? c.id;
      if (!name || name.length < 2 || !isPerson(jid)) continue;
      this.names.set(plain(jid), name);
      added = true;
    }
    return added;
  }

  /** Entrega o que juntou e recomeça vazio. Código interno (@lid) sem telefone conhecido fica de fora. */
  async take(ownPhone: string | null, resolve: (lids: string[]) => Promise<LIDMapping[] | null>): Promise<SyncContact[]> {
    const names = this.names;
    this.names = new Map();
    const lids = [...names.keys()].filter((j) => j.endsWith("@lid"));
    const found = new Map(((lids.length ? await resolve(lids) : null) ?? []).map((m) => [plain(m.lid), m.pn]));
    const people = new Map<string, string>();
    for (const [jid, name] of names) {
      const phone = phoneOfUser(jid.endsWith("@lid") ? found.get(jid) : jid);
      if (phone && phone !== ownPhone) people.set(phone, name);
    }
    return [...people].map(([phone, name]) => ({ phone, name }));
  }
}
