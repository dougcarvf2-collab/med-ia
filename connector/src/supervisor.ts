import type { Api, Claim } from "./api.ts";
import { Session, type Deps } from "./session.ts";
import { log, type SyncItem } from "./types.ts";

export const TICK_MS = 3_000;
/** O site considera fora do ar depois de 60 s sem notícia. */
const HEARTBEAT_MS = 30_000;
/** A trava vale 60 s no banco. Sem conseguir renovar, solta antes que outro processo assuma. */
const LEASE_SAFE_MS = 45_000;

/** Cuida das conexões de todas as clínicas: assume, solta e troca mensagens com o site. */
export class Supervisor {
  private sessions = new Map<string, Session>();
  private work = new Map<string, boolean>();
  private api: Api;
  private deps: Omit<Deps, "onWork">;
  private limit: number;
  private claimedAt = Date.now();
  private syncing: Promise<void> | null = null;
  private again = false;
  private soon: NodeJS.Timeout | null = null;
  private stopping = false;
  private running = false;
  private backoffUntil = 0;
  /** Última volta completa, para o teste de saúde. */
  aliveAt = Date.now();

  constructor(deps: Omit<Deps, "onWork">, limit = 50) {
    this.api = deps.api;
    this.deps = deps;
    this.limit = limit;
  }

  async run() {
    this.running = true;
    while (!this.stopping) {
      await this.tick();
      await new Promise((r) => setTimeout(r, TICK_MS));
    }
    this.running = false;
  }

  async tick() {
    const asked = Date.now();
    try {
      this.apply(await this.api.claim(this.limit), asked);
      void this.sync();
    } catch (e) {
      log("claim_failed", undefined, { error: (e as Error).message.slice(0, 80) });
      if (Date.now() - this.claimedAt > LEASE_SAFE_MS) this.closeAll();
    }
    this.aliveAt = Date.now();
  }

  private apply(claims: Claim[], asked: number) {
    if (this.stopping) return;
    this.claimedAt = asked;
    const mine = new Set(claims.map((c) => c.organization_id));
    for (const [org, s] of this.sessions) {
      if (!mine.has(org)) s.close();
      if (s.isClosed) this.sessions.delete(org);
    }
    for (const c of claims) {
      const org = c.organization_id;
      this.work.set(org, c.has_work);
      let s = this.sessions.get(org);
      if (c.stop) {
        // Sem ligação aberta aqui não há como avisar o WhatsApp; a sessão é apagada do mesmo jeito.
        s ??= new Session(org, c.paired, { ...this.deps, onWork: () => {} });
        this.sessions.delete(org);
        void s.finish(null);
      } else if (!s) {
        s = new Session(org, c.paired, { ...this.deps, onWork: () => this.poke() });
        this.sessions.set(org, s);
        log("claimed", org);
        void s.start();
      }
    }
  }
  private closeAll() {
    for (const s of this.sessions.values()) s.close();
    this.sessions.clear();
  }

  private poke() {
    if (this.soon || this.stopping) return;
    this.soon = setTimeout(() => {
      this.soon = null;
      void this.sync();
    }, 400);
  }

  /** Uma troca por vez. Pedido no meio de outra roda logo depois. */
  sync(drain = false): Promise<void> {
    if (this.syncing) {
      this.again = true;
      return this.syncing;
    }
    this.syncing = (async () => {
      do {
        this.again = false;
        await this.exchange(drain);
      } while (this.again && !this.stopping);
    })().finally(() => (this.syncing = null));
    return this.syncing;
  }

  private async exchange(drain: boolean) {
    if (!drain && Date.now() < this.backoffUntil) return;
    const due = [...this.sessions.values()].filter((s) =>
      drain ? s.backlog > 0 : s.wantsSync(this.work.get(s.org) ?? false, HEARTBEAT_MS),
    );
    for (let i = 0; i < due.length; i += 20) {
      const group = due.slice(i, i + 20);
      const items: SyncItem[] = group.map((s) => s.batch());
      const replies = await this.api.sync(items, drain).catch((e) => {
        log("sync_failed", undefined, { error: (e as Error).message.slice(0, 80) });
        this.backoffUntil = Date.now() + 10_000;
        return null;
      });
      await Promise.all(group.map((s, n) => s.handle(items[n], replies?.[s.org])));
      for (const s of group) {
        this.work.set(s.org, false);
        if (replies && s.backlog && !s.isClosed) this.poke();
      }
    }
  }

  /** Publicação ou reinício: termina o que está saindo, entrega o que chegou e solta os números. */
  async shutdown() {
    this.stopping = true;
    if (this.soon) clearTimeout(this.soon);
    const wait = async (p: Promise<unknown>, ms: number) => {
      let t: NodeJS.Timeout | undefined;
      await Promise.race([p, new Promise((r) => (t = setTimeout(r, ms)))]);
      clearTimeout(t);
    };
    const all = [...this.sessions.values()];
    if (this.syncing) await wait(this.syncing, 5_000);
    await wait(Promise.all(all.map((s) => s.idle())), 12_000);
    if (!this.syncing) await wait(this.sync(true), 8_000);
    await wait(Promise.all(all.map((s) => s.shutdown())), 5_000);
    await this.api.release().catch(() => log("release_failed"));
    log("stopped", undefined, { sessions: all.length });
  }
  get size() {
    return this.sessions.size;
  }
  get healthy() {
    return !this.running || Date.now() - this.aliveAt < 60_000;
  }
}
