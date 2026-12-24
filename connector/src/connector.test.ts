import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { BufferJSON, generateSignalPubKey, initAuthCreds, type LabelAssociation, type WASocket } from "@whiskeysockets/baileys";
import { SessionStore } from "./auth.ts";
import { LeaseLost, type Api, type Claim, type SaveItem } from "./api.ts";
import { Vault, workerToken } from "./crypto.ts";
import { PastChats } from "./history.ts";
import { LabelBook } from "./labels.ts";
import { contentOf, statusOf, toSyncMessage } from "./messages.ts";
import { Supervisor } from "./supervisor.ts";
import type { SyncItem, SyncReply } from "./types.ts";

const ORG = "aaaaaaaa-0000-0000-0000-000000000001";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(f: () => boolean, ms = 4000) {
  const end = Date.now() + ms;
  while (!f() && Date.now() < end) await sleep(10);
  assert.ok(f(), `não aconteceu: ${f}`);
}

function fakeApi() {
  const rows = new Map<string, string>();
  const calls = { qr: [] as string[], end: [] as (string | null)[], synced: [] as SyncItem[], released: 0 };
  const api: Api & { rows: typeof rows; calls: typeof calls; claims: Claim[]; reply: (i: SyncItem) => SyncReply | null; lost: boolean } = {
    rows,
    calls,
    claims: [],
    lost: false,
    reply: (i) => ({ state: i.input.state, outbox: [] }),
    claim: async () => api.claims,
    release: async () => void calls.released++,
    load: async (org, k, ids) =>
      ids.flatMap((i) => (rows.has(`${org}|${k}|${i}`) ? [{ id: i, data: rows.get(`${org}|${k}|${i}`)! }] : [])),
    save: async (org, items: SaveItem[]) => {
      if (api.lost) throw new LeaseLost();
      for (const { k, i, d } of items) d === null ? rows.delete(`${org}|${k}|${i}`) : rows.set(`${org}|${k}|${i}`, d);
    },
    setQr: async (_o, qr) => void calls.qr.push(qr),
    end: async (_o, s) => {
      calls.end.push(s);
      rows.clear();
      api.claims = [];
    },
    sentBody: async () => null,
    sync: async (items) => {
      const out: Record<string, SyncReply> = {};
      for (const i of items) {
        const r = api.reply(i);
        if (!r) throw new Error("fora do ar");
        calls.synced.push(structuredClone(i));
        out[i.org] = r;
      }
      return out;
    },
  };
  return api;
}

function fakeWhatsApp() {
  const socks: (EventEmitter & Record<string, any>)[] = [];
  const connect = (config: any) => {
    const ev = new EventEmitter();
    const s = Object.assign(ev, {
      ev,
      config,
      user: { id: "5581999990000:7@s.whatsapp.net" },
      sent: [] as any[],
      ended: false,
      resynced: 0,
      resyncAppState: async () => void s.resynced++,
      out: false,
      signalRepository: { lidMapping: {
        getPNForLID: async (l: string) => (l === "777@lid" ? "5581977776666@s.whatsapp.net" : null),
        getPNsForLIDs: async (l: string[]) => l.filter((x) => x === "777@lid").map((lid) => ({ lid, pn: "5581977776666:0@s.whatsapp.net" })),
      } },
      onWhatsApp: async (...n: string[]) => n.filter((x) => x === "558188887777").map((x) => ({ jid: `${x}@s.whatsapp.net`, exists: true })),
      sendMessage: async (jid: string, content: any, o: any) => {
        // o aviso de entrega pode chegar antes de o envio terminar
        ev.emit("messages.update", [{ key: { remoteJid: jid, fromMe: true, id: o.messageId }, update: { status: 3 } }]);
        s.sent.push({ jid, ...content, id: o.messageId });
      },
      logout: async () => void (s.out = true),
      end: () => void (s.ended = true),
    });
    socks.push(s);
    return s as unknown as WASocket;
  };
  return { socks, connect };
}
const open = (s: EventEmitter) => s.emit("connection.update", { connection: "open" });
const close = (s: EventEmitter, statusCode: number) =>
  s.emit("connection.update", { connection: "close", lastDisconnect: { error: { output: { statusCode } } } });
const claim = (o: Partial<Claim> = {}): Claim => ({ organization_id: ORG, stop: false, paired: true, has_work: false, ...o });
const text = (id: string, body: string, key = {}) => ({
  key: { id, remoteJid: "558188887777@s.whatsapp.net", fromMe: false, ...key },
  messageTimestamp: Math.floor(Date.now() / 1000),
  pushName: "Maria",
  message: { conversation: body },
});

async function setup() {
  const api = fakeApi();
  const wa = fakeWhatsApp();
  api.claims = [claim({ paired: false })];
  const sup = new Supervisor({ api, vault: new Vault("segredo"), connect: wa.connect, socketOptions: { version: [2, 3000, 1] } });
  await sup.tick();
  await until(() => wa.socks.length === 1, 20_000);
  return { api, wa, sup, sock: wa.socks[0] };
}

test("sessão volta igual do banco, sem nada legível", async () => {
  const api = fakeApi();
  const store = new SessionStore(api, new Vault("segredo"), ORG);
  const creds = initAuthCreds();
  creds.me = { id: "5581999990000:7@s.whatsapp.net", name: "Clínica" };
  await store.saveCreds(creds);
  await store.keys.set({
    session: { "5581988887777.0": generateSignalPubKey(creds.signedIdentityKey.public) },
    "lid-mapping": { "5581988887777": "777" },
    "message-secret": { x: { secret: new Uint8Array(32) } },
  });
  const plain = (v: unknown) => JSON.stringify(v, BufferJSON.replacer);
  assert.equal(plain(await store.creds()), plain(creds));
  const back = await store.keys.get("session", ["5581988887777.0", "nada"]);
  assert.deepEqual(Object.keys(back), ["5581988887777.0"]);
  assert.equal(api.rows.size, 3, "segredos por mensagem não são guardados");
  const dump = JSON.stringify([...api.rows]);
  for (const leak of ["55819", "Clínica", "me"]) assert.ok(!dump.includes(`"${leak}`) && !dump.includes("5581988887777"));

  assert.equal(await new SessionStore(api, new Vault("outro"), ORG).creds(), null, "outra chave não alcança a sessão");
  // registro trocado de lugar não abre
  const [credsRow] = [...api.rows.values()];
  for (const k of api.rows.keys()) api.rows.set(k, credsRow);
  await assert.rejects(async () => store.keys.get("session", ["5581988887777.0"]));
});

test("senha do conector é estável", () => {
  // Mesmo valor conferido em src/modules/whatsapp/web.test.ts.
  assert.equal(workerToken("chave-de-teste"), "xnHVl93EHK7_LGjLUDLH5F07lMpnvArOj6iImV_uELI");
});

test("mensagens: tipos, telefone por @lid e o que fica de fora", async () => {
  const lid = async (l: string) => (l === "777@lid" ? "5581977776666:0@s.whatsapp.net" : null);
  const conv = async (m: any) => toSyncMessage(m, lid);
  assert.equal((await conv(text("A1", "oi")))?.phone, "558188887777");
  assert.equal((await conv(text("A2", "oi", { remoteJid: "777@lid" })))?.phone, "5581977776666");
  assert.equal((await conv(text("A3", "oi", { remoteJid: "888@lid", remoteJidAlt: "5581911112222@s.whatsapp.net" })))?.phone, "5581911112222");
  assert.equal(await conv(text("A4", "oi", { remoteJid: "888@lid" })), null);
  assert.equal(await conv(text("A5", "oi", { remoteJid: "120363@g.us" })), null);
  assert.equal(await conv(text("A6", "oi", { remoteJid: "status@broadcast" })), null);
  assert.deepEqual(contentOf({ ephemeralMessage: { message: { imageMessage: { caption: "exame" } } } }), { type: "image", text: "exame" });
  assert.equal(contentOf({ reactionMessage: { text: "👍" } }), null);
  assert.equal(contentOf({ protocolMessage: {} }), null);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(statusOf), ["failed", null, "sent", "delivered", "read", "read"]);
});

test("QR code, conexão, recebimento e envio com aviso adiantado", async () => {
  const { api, sup, sock } = await setup();
  sock.emit("connection.update", { qr: "qr-1" });
  await until(() => api.calls.qr[0] === "qr-1");
  assert.equal(api.calls.synced.length, 0, "antes de conectar nada vai ao site");

  let given = false;
  api.reply = (i) => {
    const outbox = given ? [] : [{ id: 9, to: ["5581988887777", "558188887777"], body: "Olá" }];
    given = true;
    return { state: i.input.state, outbox };
  };
  open(sock);
  sock.emit("messages.upsert", { type: "notify", messages: [text("IN1", "Quero remarcar")] });
  await until(() => sock.sent.length === 1);
  assert.equal(api.calls.synced[0].input.phone, "5581999990000");
  assert.equal(sock.sent[0].jid, "558188887777@s.whatsapp.net");
  assert.equal(sock.sent[0].linkPreview, null);
  await until(() => api.calls.synced.some((s) => s.input.statuses.length));
  const all = api.calls.synced.map((s) => s.input);
  assert.deepEqual(all.flatMap((i) => i.messages.map((m) => m.waId)), ["IN1"]);
  assert.deepEqual(all.flatMap((i) => i.results), [{ id: 9, ok: true, waId: sock.sent[0].id, error: null }]);
  assert.deepEqual(all.flatMap((i) => i.statuses), [{ waId: sock.sent[0].id, status: "delivered" }]);
  await sup.shutdown();
});

test("reconecta sozinho com a mesma sessão; sessão encerrada não insiste", async () => {
  const { api, wa, sup, sock } = await setup();
  const creds = sock.config.auth.creds;
  creds.me = { id: "5581999990000:7@s.whatsapp.net" };
  sock.emit("creds.update", {});
  close(sock, 515); // normal depois da leitura do QR code
  await until(() => wa.socks.length === 2);
  assert.equal(wa.socks[1].config.auth.creds.me.id, creds.me.id);
  open(wa.socks[1]);
  close(wa.socks[1], 401);
  await until(() => api.calls.end[0] === "encerrado");
  await sup.tick();
  await sleep(50);
  assert.equal(wa.socks.length, 2);
  await sup.shutdown();
});

test("conectada mas sem sessão legível: pede nova leitura", async () => {
  const api = fakeApi();
  const wa = fakeWhatsApp();
  api.claims = [claim({ paired: true })];
  const sup = new Supervisor({ api, vault: new Vault("chave nova"), connect: wa.connect });
  await sup.tick();
  await until(() => api.calls.end[0] === "encerrado");
  assert.equal(wa.socks.length, 0);
});

test("site fora do ar: guarda no banco e entrega depois, por outro processo", async () => {
  const { api, wa, sup, sock } = await setup();
  open(sock);
  await until(() => api.calls.synced.length === 1);
  api.reply = () => null;
  sock.emit("messages.upsert", { type: "notify", messages: [text("IN9", "urgente")] });
  await until(() => [...api.rows.keys()].some((k) => k.includes("|pending|")));
  await sup.shutdown();
  assert.equal(api.calls.released, 1);
  assert.ok(sock.ended && !sock.out, "desligar não desconecta o aparelho");

  api.reply = (i) => ({ state: i.input.state, outbox: [] });
  const next = new Supervisor({ api, vault: new Vault("segredo"), connect: wa.connect, socketOptions: { version: [2, 3000, 1] } });
  await next.tick();
  await until(() => wa.socks.length === 2);
  open(wa.socks[1]);
  await until(() => api.calls.synced.some((s) => s.input.messages.some((m) => m.waId === "IN9")));
  await until(() => ![...api.rows.keys()].some((k) => k.includes("|pending|")));
  await next.shutdown();
});

test("item recusado pelo site não trava os outros", async () => {
  const { api, sup, sock } = await setup();
  open(sock);
  await until(() => api.calls.synced.length === 1);
  api.reply = (i) => (i.input.messages.some((m) => m.waId === "RUIM") ? { error: "bad_request" } : { state: "conectado", outbox: [] });
  sock.emit("messages.upsert", { type: "notify", messages: [text("B1", "um"), text("RUIM", "dois"), text("B2", "três")] });
  const got = () => api.calls.synced.flatMap((s) => s.input.messages.map((m) => m.waId));
  for (let i = 0; i < 6 && !got().includes("B2"); i++) {
    await sleep(500);
    await sup.tick();
  }
  await until(() => got().includes("B2"));
  assert.ok(got().includes("B1"));
  await sup.shutdown();
});

test("desconectar encerra o aparelho; perder a trava só fecha", async () => {
  const a = await setup();
  open(a.sock);
  a.api.claims = [claim({ stop: true, paired: false })];
  await a.sup.tick();
  await until(() => a.api.calls.end.includes(null));
  assert.ok(a.sock.out);

  const b = await setup();
  open(b.sock);
  b.api.claims = [];
  await b.sup.tick();
  assert.ok(b.sock.ended && !b.sock.out);
  assert.equal(b.api.calls.end.length, 0);

  const c = await setup();
  c.api.lost = true;
  c.sock.emit("creds.update", {});
  await until(() => c.sock.ended);
  assert.ok(!c.sock.out);
});

test("etiquetas: foto completa, nomes, código interno e o que fica de fora", async () => {
  const b = new LabelBook();
  b.contact({ id: "5581988887777@s.whatsapp.net", lid: "999@lid", name: "Maria" });
  b.contact({ id: "5581900000000@s.whatsapp.net", name: "Fora das etiquetas" });
  b.edit({ id: "1", name: " Retorno ", color: 1, deleted: false });
  b.edit({ id: "2", name: "Não lidas", color: 0, deleted: false, type: 1 });
  b.edit({ id: "3", name: "Antiga", color: 0, deleted: false });
  const chat = (labelId: string, chatId: string) => ({ type: "label_jid", labelId, chatId }) as LabelAssociation;
  for (const j of ["5581988887777@s.whatsapp.net", "999@lid", "777@lid", "888@lid", "1203@g.us", "5511@s.whatsapp.net"]) b.associate("add", chat("1", j));
  b.associate("add", chat("2", "777@lid"));
  b.associate("add", { type: "label_message", labelId: "3", chatId: "777@lid", messageId: "M" } as LabelAssociation);
  b.edit({ id: "3", name: "Antiga", color: 0, deleted: true });
  const resolve = async () => [
    { lid: "999@lid", pn: "5581988887777:0@s.whatsapp.net" },
    { lid: "777@lid", pn: "5581977776666:0@s.whatsapp.net" },
  ];
  const expected = [
    { id: "1", name: "Retorno", unresolved: 2, people: [{ phone: "5581988887777", name: "Maria" }, { phone: "5581977776666", name: null }] },
  ];
  assert.deepEqual(await b.snapshot(resolve), expected);
  const again = new LabelBook();
  again.restore(JSON.parse(JSON.stringify(b.save())));
  assert.deepEqual(await again.snapshot(resolve), expected);
  assert.ok(!JSON.stringify(b.save()).includes("Fora das etiquetas"), "a agenda inteira não é guardada");
});

test("etiquetas chegam ao site, insistem em caso de falha e só mudam quando algo muda", async () => {
  const { api, wa, sup, sock } = await setup();
  let accept = false;
  api.reply = (i) => ({ state: i.input.state, outbox: [], ...(i.input.labels ? { labels: accept } : {}) });
  const got = () => api.calls.synced.flatMap((s) => (s.input.labels ? [s.input.labels] : []));
  sock.config.auth.creds.me = { id: "5581999990000:7@s.whatsapp.net" };
  sock.emit("creds.update", {});
  open(sock);
  await until(() => sock.resynced === 1);
  sock.emit("labels.edit", { id: "5", name: "VIP", color: 0, deleted: false });
  sock.emit("labels.association", { type: "add", association: { type: "label_jid", labelId: "5", chatId: "777@lid" } });
  await until(() => got().length === 1);
  assert.deepEqual(got()[0], [{ id: "5", name: "VIP", unresolved: 0, people: [{ phone: "5581977776666", name: null }] }]);
  await sup.tick();
  await sleep(100);
  assert.equal(got().length, 1, "site recusou: espera antes de insistir");
  await sup.shutdown();
  assert.ok(![...api.rows.values()].join().includes("777"), "guardadas sem nada legível");

  // Outro processo: não relê tudo, mas entrega o que faltou confirmar.
  accept = true;
  const next = new Supervisor({ api, vault: new Vault("segredo"), connect: wa.connect, socketOptions: { version: [2, 3000, 1] } });
  await next.tick();
  await until(() => wa.socks.length === 2);
  open(wa.socks[1]);
  await until(() => got().length === 2);
  assert.equal(wa.socks[1].resynced, 1, "só a agenda, que ainda não foi entregue");
  wa.socks[1].emit("labels.association", { type: "remove", association: { type: "label_jid", labelId: "5", chatId: "777@lid" } });
  await until(() => got().length === 3);
  assert.deepEqual(got()[2][0].people, []);
  await sleep(100);
  await next.tick();
  await sleep(100);
  assert.equal(got().length, 3);
  await next.shutdown();
});

const DAY = 86_400;
const ago = (s: number) => Math.floor(Date.now() / 1000) - s;
const past = (id: string, jid: string, at: number, body: string, o: object = {}) =>
  ({ key: { id, remoteJid: jid, fromMe: false }, messageTimestamp: at, message: { conversation: body }, ...o }) as any;

test("conversas antigas: nomes, código interno, limites e o que fica de fora", async () => {
  const p = new PastChats();
  p.add({
    chats: [{ id: "777@lid", unreadCount: 3 }, { id: "558188887777@s.whatsapp.net", unreadCount: -1 }, { id: "1203@g.us" }] as any,
    contacts: [{ id: "777@lid", notify: "Perfil" }, { id: "558188887777@s.whatsapp.net", notify: "Mari" }],
    lidPnMappings: [{ lid: "777@lid", pn: "5581977776666@s.whatsapp.net" }],
    messages: [
      past("B", "777@lid", ago(DAY), "segunda", { key: { id: "B", remoteJid: "777@lid", fromMe: true }, status: 4 }),
      past("A", "777@lid", ago(2 * DAY), "primeira"),
      past("A", "777@lid", ago(2 * DAY), "primeira"),
      past("V", "777@lid", ago(100 * DAY), "velha demais"),
      past("G", "1203@g.us", ago(DAY), "grupo"),
      past("E", "5581999990000@s.whatsapp.net", ago(DAY), "nota para mim"),
      past("M", "13135550002@s.whatsapp.net", ago(DAY), "Meta AI"),
      past("S", "888@lid", ago(DAY), "sem telefone"),
      ...Array.from({ length: 120 }, (_, i) => past(`N${i}`, "558188887777@s.whatsapp.net", ago(3 * DAY) + i, `n${i}`)),
    ],
  });
  const chats = await p.take("5581999990000", async () => null, (j) => (j.startsWith("5581977776666") ? "Agenda" : undefined));
  assert.deepEqual(chats.map((c) => [c.phone, c.name, c.unread, c.messages.length]), [
    ["5581977776666", "Agenda", 3, 2],
    ["558188887777", "Mari", 1, 50],
  ]);
  assert.deepEqual(chats[0].messages.map((m) => [m.text, m.fromMe, m.status]), [["primeira", false, null], ["segunda", true, "read"]]);
  assert.equal(chats[1].messages.at(-1)!.text, "n119");
  assert.deepEqual(await p.take(null, async () => null, () => undefined), [], "não entrega duas vezes");
});

test("conversas antigas chegam em partes, insistem e sobrevivem à troca de processo", async () => {
  const { api, wa, sup, sock } = await setup();
  let accept = false;
  api.reply = (i) => ({ state: i.input.state, outbox: [], ...(i.input.chats ? { chats: accept } : {}) });
  const got = () => api.calls.synced.flatMap((s) => (s.input.chats ? [s.input.chats.length] : []));
  assert.ok(sock.config.shouldSyncHistoryMessage({ syncType: 3 }) && !sock.config.shouldSyncHistoryMessage({ syncType: 2 }));
  sock.config.auth.creds.me = { id: "5581999990000:7@s.whatsapp.net" };
  sock.emit("creds.update", {});
  open(sock);
  await until(() => api.calls.synced.length === 1);
  sock.emit("messaging-history.set", {
    chats: [],
    contacts: [],
    messages: Array.from({ length: 60 }, (_, i) => past(`H${i}`, `5581900001${100 + i}@s.whatsapp.net`, ago(DAY + i), "oi")),
  });
  await until(() => got().length === 1, 12_000);
  assert.deepEqual(got(), [10]);
  await sup.tick();
  await sleep(100);
  assert.equal(got().length, 1, "site recusou: espera antes de insistir");
  await sup.shutdown();
  assert.equal([...api.rows.keys()].filter((k) => k.includes("|history|")).length, 2);
  assert.ok(![...api.rows.values()].join().includes("55819"), "guardadas sem nada legível");

  accept = true;
  const next = new Supervisor({ api, vault: new Vault("segredo"), connect: wa.connect, socketOptions: { version: [2, 3000, 1] } });
  await next.tick();
  await until(() => wa.socks.length === 2);
  open(wa.socks[1]);
  await until(() => got().length === 7, 12_000);
  await until(() => ![...api.rows.keys()].some((k) => k.includes("|history|")));
  await next.shutdown();
});

test("agenda do celular: chega em partes, insiste e só é relida enquanto não foi entregue", async () => {
  const { api, wa, sup, sock } = await setup();
  let accept = false;
  api.reply = (i) => ({ state: i.input.state, outbox: [], ...(i.input.contacts ? { contacts: accept } : {}), ...(i.input.labels ? { labels: true } : {}) });
  const got = () => api.calls.synced.flatMap((s) => (s.input.contacts ? [s.input.contacts] : []));
  const people = [
    { id: "777@lid", name: "Só código" },
    { id: "888@lid", name: "Sem telefone" },
    { id: "999@lid", phoneNumber: "5581988887777@s.whatsapp.net", name: " Maria " },
    { id: "5581911112222@s.whatsapp.net", notify: "Só perfil" },
    { id: "5581999990000@s.whatsapp.net", name: "Eu" },
    { id: "1203@g.us", name: "Grupo" },
    ...Array.from({ length: 250 }, (_, i) => ({ id: `5581900002${100 + i}@s.whatsapp.net`, name: `P${i}` + "x" })),
  ];
  sock.config.auth.creds.me = { id: "5581999990000:7@s.whatsapp.net" };
  sock.emit("creds.update", {});
  open(sock);
  sock.emit("labels.edit", { id: "5", name: "VIP", color: 0, deleted: false });
  sock.emit("contacts.upsert", people);
  await until(() => got().length === 1, 8_000);
  assert.equal(got()[0].length, 200);
  await sup.shutdown();
  assert.ok(![...api.rows.values()].join().includes("Maria"), "nada legível guardado");

  accept = true;
  const start = async (n: number) => {
    const next = new Supervisor({ api, vault: new Vault("segredo"), connect: wa.connect, socketOptions: { version: [2, 3000, 1] } });
    await next.tick();
    await until(() => wa.socks.length === n);
    open(wa.socks[n - 1]);
    return next;
  };
  const second = await start(2);
  await until(() => wa.socks[1].resynced === 1);
  wa.socks[1].emit("contacts.upsert", people);
  await until(() => got().length === 3, 8_000);
  const all = [...got()[1], ...got()[2]];
  assert.equal(all.length, 252);
  assert.deepEqual(all.filter((p) => !/^P/.test(p.name)), [
    { phone: "5581988887777", name: "Maria" },
    { phone: "5581977776666", name: "Só código" },
  ].sort((a, b) => all.findIndex((p) => p.phone === a.phone) - all.findIndex((p) => p.phone === b.phone)));
  await sleep(200);
  await second.shutdown();
  const third = await start(3);
  await sleep(200);
  assert.equal(wa.socks[2].resynced, 0, "agenda entregue: não relê");
  await third.shutdown();
});

test("nome da agenda vale mais que o do perfil; conversa consigo mesmo fica de fora", async () => {
  const { api, sup, sock } = await setup();
  open(sock);
  sock.emit("contacts.upsert", [{ id: "558188887777@s.whatsapp.net", name: "Maria da Agenda" }]);
  sock.emit("messages.upsert", { type: "notify", messages: [text("L1", "oi"), text("L2", "nota", { remoteJid: "5581999990000@s.whatsapp.net", fromMe: true }), text("L3", "olá", { fromMe: true })] });
  const got = () => api.calls.synced.flatMap((s) => s.input.messages);
  await until(() => got().length >= 2);
  await sleep(500);
  assert.deepEqual(got().map((m) => [m.waId, m.name]), [["L1", "Maria da Agenda"], ["L3", "Maria da Agenda"]]);
  await sup.shutdown();
});
