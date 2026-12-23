import {
  DisconnectReason,
  fetchLatestWaWebVersion,
  generateMessageIDV2,
  initAuthCreds,
  makeCacheableSignalKeyStore,
  makeWASocket,
  type UserFacingSocketConfig,
  type WAMessage,
  type WASocket,
} from "@whiskeysockets/baileys";
import { SessionStore } from "./auth.ts";
import { LeaseLost, type Api } from "./api.ts";
import type { Vault } from "./crypto.ts";
import { ignoreJid, isPerson, phoneOfUser, statusOf, toSyncMessage } from "./messages.ts";
import { log, type OutboxItem, type OutStatus, type SendResult, type StatusChange, type SyncItem, type SyncMessage, type SyncReply } from "./types.ts";

/** Queda curta não vira "desconectado" na tela. */
const DOWN_GRACE_MS = 15_000;
const SEND_TIMEOUT_MS = 30_000;
/** Mensagens que chegaram com o conector parado: no máximo 3 dias, como na extensão. */
const MAX_AGE_S = 3 * 86_400;
const VERSION_TTL_MS = 6 * 3_600_000;

type Queue = { results: SendResult[]; messages: SyncMessage[]; statuses: StatusChange[] };
export type Deps = {
  api: Api;
  vault: Vault;
  /** Cria a ligação com o WhatsApp. Trocada nos testes. */
  connect?: (config: UserFacingSocketConfig) => WASocket;
  socketOptions?: Partial<UserFacingSocketConfig>;
  /** Avisa que há algo novo para mandar ao site. */
  onWork: () => void;
};

// O registro da biblioteca cita telefones e chaves: fica desligado.
const noop = () => {};
const silent = { level: "silent", child: () => silent, trace: noop, debug: noop, info: noop, warn: noop, error: noop };

let version: { value: [number, number, number]; at: number } | null = null;
async function waVersion(options: Partial<UserFacingSocketConfig>) {
  if (options.version) return options.version;
  if (version && Date.now() - version.at < VERSION_TTL_MS) return version.value;
  const r = await fetchLatestWaWebVersion(options.options ?? {}).catch(() => null);
  if (!r?.isLatest) return undefined; // usa a versão que veio com a biblioteca
  version = { value: r.version as [number, number, number], at: Date.now() };
  return version.value;
}

/** A conexão de uma clínica: um número, uma ligação com o WhatsApp. */
export class Session {
  readonly org: string;
  private deps: Deps;
  private store: SessionStore;
  private sock: WASocket | null = null;
  private generation = 0;
  private open = false;
  private paired: boolean;
  private everOpen = false;
  private phone: string | null = null;
  private downSince = 0;
  private closed = false;
  private attempts = 0;
  private retry: NodeJS.Timeout | null = null;
  private queue: Queue = { results: [], messages: [], statuses: [] };
  private own = new Map<string, OutStatus | null | "done">(); // enviadas daqui: aviso que chegou antes do resultado
  private chain: Promise<void> = Promise.resolve();
  private saving: Promise<void> = Promise.resolve();
  private failures = 0;
  private oneByOne = false;
  private pendingSaved = false;
  private reported = "";
  lastSync = 0;

  constructor(org: string, paired: boolean, deps: Deps) {
    this.org = org;
    this.paired = paired;
    this.deps = deps;
    this.store = new SessionStore(deps.api, deps.vault, org);
  }

  /* ---------- Ligação com o WhatsApp ---------- */

  async start() {
    try {
      const { queue } = (await this.store.read("pending", ["queue"])) as { queue?: Queue };
      if (queue) {
        for (const k of ["results", "messages", "statuses"] as const) (this.queue[k] as unknown[]).unshift(...queue[k]);
        this.pendingSaved = true;
      }
      await this.connect();
    } catch (e) {
      this.failed(e);
    }
  }

  private failed(e: unknown) {
    if (this.closed) return;
    if (e instanceof LeaseLost) return this.close();
    log("connect_failed", this.org, { error: (e as Error).message.slice(0, 80) });
    this.reconnect();
  }

  private async connect() {
    const gen = ++this.generation;
    const saved = await this.store.creds();
    // Clínica conectada sem sessão legível (a chave do servidor mudou): precisa de nova leitura.
    if (!saved && this.paired) return void this.finish("encerrado");
    const creds = saved ?? initAuthCreds();
    const v = await waVersion(this.deps.socketOptions ?? {});
    if (this.closed || gen !== this.generation) return;
    const sock = (this.deps.connect ?? makeWASocket)({
      auth: { creds, keys: makeCacheableSignalKeyStore(this.store.keys, silent) },
      logger: silent,
      browser: ["MED.IA", "Chrome", "1.0.0"],
      ...(v ? { version: v } : {}),
      markOnlineOnConnect: false, // o celular continua recebendo as notificações
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false, // conversas antigas do celular não são importadas
      emitOwnEvents: false,
      generateHighQualityLinkPreview: false,
      shouldIgnoreJid: ignoreJid,
      getMessage: async (key) => {
        if (!key.fromMe || !key.id) return undefined;
        const body = await this.deps.api.sentBody(this.org, key.id).catch(() => null);
        return body ? { conversation: body } : undefined;
      },
      ...this.deps.socketOptions,
    });
    this.sock = sock;
    const mine = () => this.sock === sock && !this.closed;

    sock.ev.on("creds.update", () => {
      this.saving = this.saving
        .then(() => this.store.saveCreds(creds))
        .catch(async (e) => {
          if (e instanceof LeaseLost) throw e;
          await new Promise((r) => setTimeout(r, 1000));
          await this.store.saveCreds(creds);
        })
        .catch((e) => {
          if (e instanceof LeaseLost) this.close();
          else log("creds_save_failed", this.org);
        });
    });
    sock.ev.on("connection.update", (u) => {
      if (!mine()) return;
      if (u.qr) {
        this.deps.api.setQr(this.org, u.qr).catch((e) => {
          if (e instanceof LeaseLost) this.close();
        });
      }
      if (u.connection === "open") {
        this.open = this.everOpen = true;
        this.attempts = 0;
        this.downSince = 0;
        this.phone = phoneOfUser(sock.user?.id);
        log("open", this.org);
        this.deps.onWork();
      }
      if (u.connection === "close") {
        const code = (u.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        this.sock = null;
        if (this.open || !this.downSince) this.downSince = Date.now();
        this.open = false;
        log("closed", this.org, { code });
        this.afterClose(code, Boolean(creds.me));
      }
    });
    sock.ev.on("messages.upsert", ({ messages }) => {
      if (mine()) for (const m of messages) this.receive(sock, m).catch(() => log("message_failed", this.org));
    });
    sock.ev.on("messages.update", (updates) => {
      if (!mine()) return;
      for (const { key, update } of updates) {
        const status = statusOf(update.status);
        if (!key.fromMe || !key.id || !isPerson(key.remoteJid) || !status || status === "sent") continue;
        if (this.own.has(key.id) && this.own.get(key.id) !== "done") this.own.set(key.id, status);
        else this.add("statuses", { waId: key.id, status });
      }
    });
  }

  private afterClose(code: number | undefined, paired: boolean) {
    if (this.closed) return;
    if (code === DisconnectReason.restartRequired) return this.reconnect(300); // normal logo depois de ler o QR code
    if (paired && (code === DisconnectReason.loggedOut || code === DisconnectReason.multideviceMismatch))
      return void this.finish("encerrado");
    if (paired && code === DisconnectReason.forbidden) return void this.finish("bloqueado");
    if (code === 405) version = null; // versão antiga recusada: busca a atual
    // Outra ligação com a mesma sessão: insistir derruba as duas.
    this.reconnect(code === DisconnectReason.connectionReplaced ? 60_000 : undefined);
  }

  private reconnect(ms = Math.min(2_000 * 2 ** this.attempts++, 60_000)) {
    if (this.closed) return;
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(() => {
      this.saving.then(() => this.connect()).catch((e) => this.failed(e));
    }, ms);
  }

  /* ---------- Mensagens ---------- */

  private add<K extends keyof Queue>(kind: K, item: Queue[K][number]) {
    (this.queue[kind] as unknown[]).push(item);
    this.deps.onWork();
  }

  private async receive(sock: WASocket, msg: WAMessage) {
    if (msg.key.id && this.own.has(msg.key.id)) return;
    const m = await toSyncMessage(msg, (lid) => sock.signalRepository.lidMapping.getPNForLID(lid));
    if (!m || m.at < Date.now() / 1000 - MAX_AGE_S) return;
    this.add("messages", m);
  }

  /** Uma por vez. Se uma travar, as outras seguem depois de 30 s; o resultado dela ainda vale. */
  private enqueue(items: OutboxItem[]) {
    for (const item of items) {
      this.chain = this.chain.then(async () => {
        let t: NodeJS.Timeout | undefined;
        await Promise.race([this.send(item), new Promise((r) => (t = setTimeout(r, SEND_TIMEOUT_MS)))]);
        clearTimeout(t);
      });
    }
  }

  private async send(item: OutboxItem) {
    let waId: string | null = null;
    let result: SendResult;
    try {
      const sock = this.sock;
      if (!sock || !this.open) throw new Error("O WhatsApp estava desconectado. Tente de novo.");
      // Confere com o WhatsApp a forma certa do número (com ou sem o 9).
      const found = await sock.onWhatsApp(...item.to);
      const jid = found?.find((f) => f.exists)?.jid;
      if (!jid) throw new Error("Esse número não tem WhatsApp.");
      waId = generateMessageIDV2(sock.user?.id);
      this.own.set(waId, null);
      await sock.sendMessage(jid, { text: item.body, linkPreview: null }, { messageId: waId });
      result = { id: item.id, ok: true, waId, error: null };
    } catch (e) {
      result = { id: item.id, ok: false, waId, error: String((e as Error)?.message ?? e).slice(0, 200) };
    }
    this.add("results", result);
    if (waId) {
      const late = this.own.get(waId);
      this.own.set(waId, "done");
      if (late && late !== "done" && result.ok) this.add("statuses", { waId, status: late });
      if (this.own.size > 1000) this.own.delete(this.own.keys().next().value!);
    }
  }

  /* ---------- Troca com o site ---------- */

  private get state(): "conectado" | "desconectado" {
    return this.open && this.phone ? "conectado" : "desconectado";
  }
  /** Quem ainda não leu o QR code não tem nada a contar ao site. */
  wantsSync(hasWork: boolean, heartbeatMs: number) {
    if (this.closed) return false;
    if (!this.open && this.downSince && Date.now() - this.downSince < DOWN_GRACE_MS) return false;
    if (!this.everOpen && !this.downSince) return false;
    if (this.state !== this.reported || Date.now() - this.lastSync > heartbeatMs) return true;
    if (this.queue.results.length) return true;
    return this.open && (hasWork || this.queue.messages.length + this.queue.statuses.length > 0);
  }
  batch(): SyncItem {
    const on = this.state === "conectado";
    const q = this.queue;
    let part: Queue;
    if (this.oneByOne) {
      // Depois de falhas seguidas, um item por vez para achar o que está travando.
      const r = q.results.slice(0, 1);
      const m = on && !r.length ? q.messages.slice(0, 1) : [];
      part = { results: r, messages: m, statuses: on && !r.length && !m.length ? q.statuses.slice(0, 1) : [] };
    } else {
      part = {
        results: q.results.slice(0, 20),
        messages: on ? q.messages.slice(0, 20) : [],
        statuses: on ? q.statuses.slice(0, 100) : [],
      };
    }
    return { org: this.org, input: { state: this.state, phone: this.phone, ...part } };
  }
  private drop(sent: SyncItem) {
    for (const k of ["results", "messages", "statuses"] as const) this.queue[k].splice(0, sent.input[k].length);
  }
  get backlog() {
    return this.queue.results.length + this.queue.messages.length + this.queue.statuses.length;
  }

  async handle(sent: SyncItem, reply: SyncReply | undefined) {
    if (!reply || "error" in reply) {
      if (reply?.error === "lease_lost") return this.close();
      this.failures++;
      const bad = reply?.error === "bad_request";
      const alone = this.oneByOne && sent.input.results.length + sent.input.messages.length + sent.input.statuses.length === 1;
      if (alone && (bad || (reply && this.failures >= 10))) {
        log("item_discarded", this.org);
        this.drop(sent);
        this.failures = 5;
      }
      if (bad || this.failures >= 5) this.oneByOne = true;
      await this.savePending();
      return;
    }
    this.failures = 0;
    this.oneByOne = false;
    this.lastSync = Date.now();
    this.reported = sent.input.state;
    this.drop(sent);
    if (this.pendingSaved && !this.backlog) {
      await this.store.write("pending", "queue", null).then(() => (this.pendingSaved = false), noop);
    }
    if (reply.state === "numero_em_uso") return void this.finish("numero_em_uso");
    this.enqueue(reply.outbox);
  }
  /** O site não respondeu: guarda o que chegou, para não perder se este processo parar. */
  private async savePending() {
    if (!this.backlog) return;
    await this.store.write("pending", "queue", this.queue).then(() => (this.pendingSaved = true), noop);
  }

  /* ---------- Fim ---------- */

  /** Encerra o aparelho no WhatsApp (se ainda ligado) e apaga a sessão. null: pedido da clínica. */
  async finish(state: "encerrado" | "bloqueado" | "numero_em_uso" | null) {
    if (this.closed) return;
    const sock = this.sock;
    const linked = this.open;
    this.stop();
    if (linked && sock) {
      await Promise.race([sock.logout().catch(noop), new Promise((r) => setTimeout(r, 5_000))]);
      await new Promise((r) => setTimeout(r, 500)); // tempo de o aviso sair pela rede
    }
    sock?.end(undefined);
    await this.saving;
    await this.deps.api.end(this.org, state).catch(() => log("end_failed", this.org));
    log("finished", this.org, { state });
  }

  private stop() {
    this.closed = true;
    if (this.retry) clearTimeout(this.retry);
    this.sock = null;
    this.open = false;
  }
  /** Fecha só a ligação; a sessão continua valendo para outro processo. */
  close() {
    if (this.closed) return;
    const sock = this.sock;
    this.stop();
    sock?.end(undefined);
    log("released", this.org);
  }
  get isClosed() {
    return this.closed;
  }
  /** Antes de desligar: espera o envio em andamento. */
  idle = () => this.chain;
  async shutdown() {
    await this.savePending();
    const saving = this.saving;
    this.close();
    await saving;
  }
}
