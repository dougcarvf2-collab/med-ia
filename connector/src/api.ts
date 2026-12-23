import type { SyncItem, SyncReply } from "./types.ts";
import { workerToken } from "./crypto.ts";

export type Claim = { organization_id: string; stop: boolean; paired: boolean; has_work: boolean };
export type SaveItem = { k: string; i: string; d: string | null };

/** Tudo o que o conector pede ao banco e ao site. */
export interface Api {
  claim(limit: number): Promise<Claim[]>;
  release(): Promise<void>;
  load(org: string, kind: string, ids: string[]): Promise<{ id: string; data: string }[]>;
  save(org: string, items: SaveItem[]): Promise<void>;
  setQr(org: string, qr: string): Promise<void>;
  end(org: string, state: "encerrado" | "bloqueado" | "numero_em_uso" | null): Promise<void>;
  sentBody(org: string, waId: string): Promise<string | null>;
  sync(items: SyncItem[], drain: boolean): Promise<Record<string, SyncReply>>;
}

export class LeaseLost extends Error {}

export function createApi(o: { supabaseUrl: string; serviceKey: string; site: string; worker: string }): Api {
  const headers = {
    "Content-Type": "application/json",
    apikey: o.serviceKey,
    Authorization: `Bearer ${o.serviceKey}`,
  };
  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const res = await fetch(`${o.supabaseUrl}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers,
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    if (!res.ok) {
      if (text.includes("lease_lost")) throw new LeaseLost("lease_lost");
      throw new Error(`${name}_${res.status}`); // sem o corpo: pode citar dados
    }
    return (text ? JSON.parse(text) : null) as T;
  }
  const lease = (org: string) => ({ p_org: org, p_worker: o.worker });
  return {
    claim: (limit) => rpc("claim_whatsapp_sessions", { p_worker: o.worker, p_limit: limit }),
    release: () => rpc("release_whatsapp_sessions", { p_worker: o.worker }),
    load: (org, kind, ids) => rpc("load_whatsapp_session", { ...lease(org), p_kind: kind, p_ids: ids }),
    save: (org, items) => rpc("save_whatsapp_session", { ...lease(org), p_items: items }),
    setQr: (org, qr) => rpc("set_whatsapp_qr", { ...lease(org), p_qr: qr }),
    end: (org, state) => rpc("end_whatsapp_session", { ...lease(org), p_state: state }),
    async sentBody(org, waId) {
      const q = new URLSearchParams({ select: "body", wa_message_id: `eq.web:${org}:o:${waId}`, limit: "1" });
      const res = await fetch(`${o.supabaseUrl}/rest/v1/messages?${q}`, {
        headers,
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return null;
      return ((await res.json()) as { body: string }[])[0]?.body ?? null;
    },
    async sync(items, drain) {
      const res = await fetch(`${o.site}/api/whatsapp/servidor/sincronizar`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${workerToken(o.serviceKey)}` },
        body: JSON.stringify({ worker: o.worker, drain, items }),
        redirect: "error",
        signal: AbortSignal.timeout(35_000),
      });
      if (!res.ok) throw new Error(`sync_${res.status}`);
      return ((await res.json()) as { results: Record<string, SyncReply> }).results;
    },
  };
}
