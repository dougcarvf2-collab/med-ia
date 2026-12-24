import {
  DisconnectReason,
  fetchLatestWaWebVersion,
  generateMessageIDV2,
  initAuthCreds,
  makeCacheableSignalKeyStore,
  makeWASocket,
  proto,
  type UserFacingSocketConfig,
  type WAMessage,
  type WASocket,
} from "@whiskeysockets/baileys";
import { SessionStore } from "./auth.ts";
import { LeaseLost, type Api } from "./api.ts";
import { PhoneBook } from "./contacts.ts";
import type { Vault } from "./crypto.ts";
import { PastChats } from "./history.ts";
import { LabelBook } from "./labels.ts";
import { ignoreJid, isPerson, phoneOfUser, statusOf, toSyncMessage } from "./messages.ts";
import { log, type OutboxItem, type OutStatus, type SendResult, type SyncChat, type SyncContact, type StatusChange, type SyncItem, type SyncLabel, type SyncMessage, type SyncReply } from "./types.ts";

/** Queda curta não vira "desconectado" na tela. */
const DOWN_GRACE_MS = 15_000;
const SEND_TIMEOUT_MS = 30_000;
/** Mensagens que chegaram com o conector parado: no máximo 3 dias, como na extensão. */
const MAX_AGE_S = 3 * 86_400;
/** Várias mudanças de etiqueta seguidas viram uma troca só. */
const LABELS_DELAY_MS = 1_500;
const LABELS_RETRY_MS = 60_000;
/** Partes do WhatsApp que trazem etiquetas e nomes da agenda (com o telefone de quem aparece só por código). */
const LABEL_SOURCES = ["critical_unblock_low", "regular_high", "regular_low", "regular"] as const;
/** Só a agenda, para quem conectou antes de ela ser importada. */
const CONTACT_SOURCE = ["critical_unblock_low"] as const;
const CONTACTS_DELAY_MS = 3_000;
const CONTACTS_RETRY_MS = 30_000;
const CONTACTS_BATCH = 200;
/** As conversas antigas chegam em partes; espera acalmar para já ter os nomes da agenda. */
const PAST_DELAY_MS = 8_000;
const PAST_RETRY_MS = 30_000;
const PAST_BATCH = 10;
/** Guardadas em pedaços se o processo parar no meio: o WhatsApp não manda de novo. */
const PAST_CHUNK = 50;
const PAST_CHUNKS = Array.from({ length: 20 }, (_, i) => String(i));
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
  private book = new LabelBook();
  private labelsKnown = false; // já lidas alguma vez nesta conexão
  private labels: SyncLabel[] | null = null; // foto pronta para o site
  private labelsAt = 0; // não antes disto
  private labelsTimer: NodeJS.Timeout | null = null;
  private past = new PastChats();
  private pastTimer: NodeJS.Timeout | null = null;
  private pastReady: SyncChat[] = []; // prontas para o site
  private pastAt = 0; // não antes disto
  private pastSaved = false;
  private phoneBook = new PhoneBook();
  private contactsKnown = false; // a agenda já foi entregue alguma vez nesta conexão
  private contactsTimer: NodeJS.Timeout | null = null;
  private contacts: SyncContact[] = []; // prontos para o site
  private contactsAt = 0; // não antes disto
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
      const { book } = await this.store.read("labels", ["book"]);
      if (book) {
        this.book.restore(book as ReturnType<LabelBook["save"]>);
        this.labelsKnown = true;
      }
      this.contactsKnown = Boolean((await this.store.read("contacts", ["known"])).known);
      const past = Object.values(await this.store.read("history", PAST_CHUNKS)) as SyncChat[][];
      if (past.length) {
        this.pastReady = past.flat();
        this.pastSaved = true;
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

  /** Partes do WhatsApp que ainda precisam ser lidas do começo. */
  private get unread() {
    return !this.labelsKnown ? LABEL_SOURCES : !this.contactsKnown ? CONTACT_SOURCE : [];
  }
  private async connect() {
    const gen = ++this.generation;
    const saved = await this.store.creds();
    // Clínica conectada sem sessão legível (a chave do servidor mudou): precisa de nova leitura.
    if (!saved && this.paired) return void this.finish("encerrado");
    const creds = saved ?? initAuthCreds();
    // Etiquetas nunca lidas: esquece até onde já leu, para o WhatsApp mandar todas e não só as mudanças.
    // A agenda também: se este processo parar antes de entregá-la inteira, o próximo pede de novo.
    if (saved && this.unread.length)
      await this.store.keys.set({ "app-state-sync-version": Object.fromEntries(this.unread.map((n) => [n, null])) });
    const v = await waVersion(this.deps.socketOptions ?? {});
    if (this.closed || gen !== this.generation) return;
    const sock = (this.deps.connect ?? makeWASocket)({
      auth: { creds, keys: makeCacheableSignalKeyStore(this.store.keys, silent) },
      logger: silent,
      browser: ["MED.IA", "Chrome", "1.0.0"],
      ...(v ? { version: v } : {}),
      markOnlineOnConnect: false, // o celular continua recebendo as notificações
      syncFullHistory: false,
      // Conversas recentes do celular, que só vêm logo depois da leitura do QR code; o arquivo completo, não.
      shouldSyncHistoryMessage: ({ syncType }) => syncType !== proto.HistorySync.HistorySyncType.FULL,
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
        if (this.book.dirty) this.labelsChanged();
        // Logo depois do QR code a chave ainda não chegou; a biblioteca repete sozinha quando ela chega.
        if (this.unread.length) sock.resyncAppState(this.unread, true).catch(() => log("labels_failed", this.org));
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
    this.listenLabels(sock, mine);
    sock.ev.on("messaging-history.set", (set) => {
      if (!mine()) return;
      this.past.add(set);
      this.pastChanged();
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

  /* ---------- Etiquetas ---------- */

  private listenLabels(sock: WASocket, mine: () => boolean) {
    sock.ev.on("labels.edit", (l) => {
      if (!mine()) return;
      this.book.edit(l);
      this.labelsChanged();
    });
    sock.ev.on("labels.association", ({ type, association }) => {
      if (mine() && this.book.associate(type, association)) this.labelsChanged();
    });
    sock.ev.on("contacts.upsert", (list) => {
      if (!mine()) return;
      if (list.filter((c) => this.book.contact(c)).length) this.labelsChanged();
      if (this.pastTimer) this.pastChanged();
      if (this.phoneBook.add(list)) this.contactsChanged();
    });
    sock.ev.on("lid-mapping.update", () => {
      if (mine() && this.book.unresolved) this.labelsChanged();
    });
  }
  private labelsChanged(ms = LABELS_DELAY_MS) {
    if (this.labelsTimer || this.closed) return;
    this.labelsTimer = setTimeout(() => {
      this.labelsTimer = null;
      this.prepareLabels().catch((e) => {
        if (e instanceof LeaseLost) return this.close();
        log("labels_failed", this.org);
        this.labelsChanged(LABELS_RETRY_MS);
      });
    }, ms);
  }
  private async prepareLabels() {
    const sock = this.sock;
    if (!sock || this.closed) return; // ao reconectar, tenta de novo
    this.book.dirty = true;
    await this.saveLabels();
    const labels = await this.book.snapshot((lids) => sock.signalRepository.lidMapping.getPNsForLIDs(lids));
    if (this.closed) return;
    this.labels = labels;
    this.labelsAt = 0;
    this.deps.onWork();
  }
  private async saveLabels() {
    await this.store.write("labels", "book", this.book.save());
    this.labelsKnown = true;
  }
  private get labelsDue() {
    // Só para clínica que o site já dá como conectada, e sem mensagem esperando.
    return !!this.labels && this.open && this.reported === "conectado" && !this.backlog && Date.now() >= this.labelsAt;
  }
  private async labelsAnswered(sent: SyncLabel[], reply: SyncReply | undefined) {
    if (!reply || "error" in reply || !reply.labels) {
      if (reply && "error" in reply && reply.error === "bad_request") {
        log("labels_refused", this.org);
        this.labels = null;
      }
      this.labelsAt = Date.now() + LABELS_RETRY_MS;
      return;
    }
    if (this.labels !== sent) return; // mudou de novo no meio da troca
    this.labels = null;
    if (this.labelsTimer) return;
    this.book.dirty = false;
    await this.saveLabels().catch(() => log("labels_failed", this.org));
  }

  /* ---------- Agenda do celular ---------- */

  private contactsChanged(ms = CONTACTS_DELAY_MS) {
    if (this.closed) return;
    if (this.contactsTimer) clearTimeout(this.contactsTimer);
    this.contactsTimer = setTimeout(() => {
      this.contactsTimer = null;
      this.prepareContacts()
        .then(() => this.deps.onWork())
        .catch(() => log("contacts_failed", this.org));
    }, ms);
  }
  private async prepareContacts() {
    const sock = this.sock;
    if (!sock || !this.phone) return this.contactsChanged(CONTACTS_RETRY_MS); // reconectando logo depois do QR code
    const people = await this.phoneBook.take(this.phone, (lids) => sock.signalRepository.lidMapping.getPNsForLIDs(lids));
    log("contacts", this.org, { people: people.length });
    this.contacts.push(...people);
  }
  private get contactsDue() {
    return (
      this.contacts.length > 0 && this.open && this.reported === "conectado" && !this.backlog && Date.now() >= this.contactsAt
    );
  }
  private async contactsAnswered(sent: SyncContact[], reply: SyncReply | undefined) {
    if (!reply || "error" in reply || !reply.contacts) {
      this.contactsAt = Date.now() + CONTACTS_RETRY_MS;
      return;
    }
    this.contacts.splice(0, sent.length);
    if (this.contacts.length || this.contactsTimer || this.contactsKnown) return;
    await this.store.write("contacts", "known", true).then(() => (this.contactsKnown = true), noop);
  }

  /* ---------- Conversas que já estavam no celular ---------- */

  private pastChanged(ms = PAST_DELAY_MS) {
    if (this.closed) return;
    if (this.pastTimer) clearTimeout(this.pastTimer);
    this.pastTimer = setTimeout(() => {
      this.pastTimer = null;
      this.preparePast()
        .then(() => this.deps.onWork())
        .catch(() => log("history_failed", this.org));
    }, ms);
  }
  private async preparePast() {
    const sock = this.sock;
    if (!sock || !this.phone) return this.pastChanged(PAST_RETRY_MS); // reconectando logo depois do QR code
    const chats = await this.past.take(
      this.phone,
      (lids) => sock.signalRepository.lidMapping.getPNsForLIDs(lids),
      this.book.nameOf,
    );
    log("history", this.org, { chats: chats.length });
    this.pastReady.push(...chats);
  }
  private get pastDue() {
    return (
      this.pastReady.length > 0 && this.open && this.reported === "conectado" && !this.backlog && Date.now() >= this.pastAt
    );
  }
  private async pastAnswered(sent: SyncChat[], reply: SyncReply | undefined) {
    if (!reply || "error" in reply || !reply.chats) {
      this.pastAt = Date.now() + PAST_RETRY_MS;
      return;
    }
    this.pastReady.splice(0, sent.length);
    if (!this.pastReady.length && this.pastSaved) await this.savePast().catch(noop);
  }
  private async savePast() {
    for (const [i, id] of PAST_CHUNKS.entries()) {
      const chunk = this.pastReady.slice(i * PAST_CHUNK, (i + 1) * PAST_CHUNK);
      if (chunk.length || this.pastSaved) await this.store.write("history", id, chunk.length ? chunk : null);
    }
    this.pastSaved = this.pastReady.length > 0;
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
    if (!m || m.phone === this.phone || m.at < Date.now() / 1000 - MAX_AGE_S) return;
    const saved = [msg.key.remoteJid, msg.key.remoteJidAlt, `${m.phone}@s.whatsapp.net`].map(this.book.nameOf).find(Boolean);
    if (saved) m.name = saved.slice(0, 120);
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
    if (this.queue.results.length || this.labelsDue || this.pastDue || this.contactsDue) return true;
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
    const extra = this.labelsDue
      ? { labels: this.labels! }
      : this.pastDue
        ? { chats: this.pastReady.slice(0, PAST_BATCH) }
        : this.contactsDue
          ? { contacts: this.contacts.slice(0, CONTACTS_BATCH) }
          : {};
    return { org: this.org, input: { state: this.state, phone: this.phone, ...part, ...extra } };
  }
  private drop(sent: SyncItem) {
    for (const k of ["results", "messages", "statuses"] as const) this.queue[k].splice(0, sent.input[k].length);
  }
  get backlog() {
    return this.queue.results.length + this.queue.messages.length + this.queue.statuses.length;
  }

  /** Ainda há o que mandar agora. */
  get more() {
    return this.backlog > 0 || this.labelsDue || this.pastDue || this.contactsDue;
  }

  async handle(sent: SyncItem, reply: SyncReply | undefined) {
    if (sent.input.labels) await this.labelsAnswered(sent.input.labels, reply);
    if (sent.input.chats) await this.pastAnswered(sent.input.chats, reply);
    if (sent.input.contacts) await this.contactsAnswered(sent.input.contacts, reply);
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
    if (this.labelsTimer) clearTimeout(this.labelsTimer);
    if (this.pastTimer) clearTimeout(this.pastTimer);
    if (this.contactsTimer) clearTimeout(this.contactsTimer);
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
    if (this.labelsTimer) await this.saveLabels().catch(noop);
    if (this.pastTimer) await this.preparePast().catch(noop);
    if (this.pastReady.length) await this.savePast().catch(() => log("history_save_failed", this.org));
    const saving = this.saving;
    this.close();
    await saving;
  }
}
