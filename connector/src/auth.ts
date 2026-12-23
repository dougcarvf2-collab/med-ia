import {
  BufferJSON,
  proto,
  type AuthenticationCreds,
  type SignalDataTypeMap,
  type SignalKeyStore,
} from "@whiskeysockets/baileys";
import type { Api, SaveItem } from "./api.ts";
import type { Vault } from "./crypto.ts";

/** Sessão do WhatsApp guardada no banco, criptografada. Cada gravação é tudo ou nada e exige a trava do número. */
export class SessionStore {
  private api: Api;
  private vault: Vault;
  private org: string;
  constructor(api: Api, vault: Vault, org: string) {
    this.api = api;
    this.vault = vault;
    this.org = org;
  }

  private place = (kind: string, id: string) => `${this.org}\n${kind}\n${id}`;
  private item(kind: string, id: string, value: unknown): SaveItem {
    return {
      k: kind,
      i: this.vault.id(this.org, kind, id),
      d: value == null ? null : this.vault.seal(this.place(kind, id), JSON.stringify(value, BufferJSON.replacer)),
    };
  }

  async read(kind: string, ids: string[]): Promise<Record<string, unknown>> {
    if (!ids.length) return {};
    const byCode = new Map(ids.map((id) => [this.vault.id(this.org, kind, id), id]));
    const rows = await this.api.load(this.org, kind, [...byCode.keys()]);
    const out: Record<string, unknown> = {};
    for (const r of rows) {
      const id = byCode.get(r.id);
      if (id !== undefined) out[id] = JSON.parse(this.vault.open(this.place(kind, id), r.data), BufferJSON.reviver);
    }
    return out;
  }
  write(kind: string, id: string, value: unknown) {
    return this.api.save(this.org, [this.item(kind, id, value)]);
  }

  /** null: nada guardado, ou guardado com outra chave do servidor. */
  async creds(): Promise<AuthenticationCreds | null> {
    const { main } = await this.read("creds", ["main"]);
    return (main as AuthenticationCreds | undefined) ?? null;
  }
  saveCreds = (creds: AuthenticationCreds) => this.write("creds", "main", creds);

  keys: SignalKeyStore = {
    get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
      // "message-secret" serve a enquetes e edições, que não usamos: não guardamos um registro por mensagem.
      if (type === "message-secret") return {};
      const found = await this.read(type, ids);
      if (type === "app-state-sync-key") {
        for (const id in found) found[id] = proto.Message.AppStateSyncKeyData.fromObject(found[id] as object);
      }
      return found as { [id: string]: SignalDataTypeMap[T] };
    },
    set: async (data) => {
      const items: SaveItem[] = [];
      for (const [type, rows] of Object.entries(data)) {
        if (type === "message-secret") continue;
        for (const [id, value] of Object.entries(rows ?? {})) items.push(this.item(type, id, value));
      }
      if (items.length) await this.api.save(this.org, items);
    },
  };
}
