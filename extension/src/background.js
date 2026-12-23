// Fala com o servidor do MED.IA: manda mensagens e resultados, busca o que falta enviar.
// O ritmo fica aqui (e não na página) porque o Chrome desacelera abas em segundo plano.
const SITE = "__SITE__";
const FAST_MS = 5_000;
const IDLE_MS = 10_000; // sem conversa há 10 minutos
const IDLE_AFTER_MS = 10 * 60_000;

const ports = new Map(); // porta → { state, phone, hello }
let queue = { results: [], messages: [], statuses: [] };
let lastActivity = Date.now();
let busy = false;
let timer = null;
let soon = null;
let failures = 0;

const loaded = chrome.storage.session.get("queue").then((s) => {
  if (s.queue) for (const k of Object.keys(queue)) queue[k] = [...s.queue[k], ...queue[k]];
});
const saveQueue = () => chrome.storage.session.set({ queue });
const token = async () => (await chrome.storage.local.get("token")).token || null;

async function setStatus(patch) {
  const { status } = await chrome.storage.session.get("status");
  const next = { ...status, ...patch };
  await chrome.storage.session.set({ status: next });
  const ok = next.state === "conectado" && !next.error;
  await chrome.action.setBadgeText({ text: ok ? "" : "!" });
  await chrome.action.setBadgeBackgroundColor({ color: "#c2410c" });
}

function add(kind, item) {
  queue[kind].push(item);
  lastActivity = Date.now();
  saveQueue();
  clearTimeout(soon);
  soon = setTimeout(sync, 400);
}

/** A porta com o WhatsApp Web aberto e conectado; senão, qualquer uma. */
function activePort() {
  const all = [...ports];
  return all.findLast(([, p]) => p.state === "conectado") || all.at(-1) || null;
}

async function sync() {
  if (busy) return;
  busy = true;
  let more = false;
  try {
    await loaded;
    const active = activePort();
    const key = await token();
    if (!active || !key) return;
    const [port, info] = active;
    if (!info.state) return; // a página ainda não respondeu
    const on = info.state === "conectado";

    // Depois de falhas seguidas do servidor, manda uma por vez para achar a que está travando.
    const size = failures >= 5 ? 1 : 20;
    const batch = {
      results: queue.results.slice(0, size),
      messages: on ? queue.messages.slice(0, size) : [],
      statuses: on ? queue.statuses.slice(0, size === 1 ? 1 : 100) : [],
    };
    const drop = () => {
      for (const k of Object.keys(batch)) queue[k].splice(0, batch[k].length);
      return saveQueue();
    };

    let res;
    try {
      res = await fetch(`${SITE}/api/whatsapp/web/sincronizar`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ state: info.state, phone: info.phone, hello: on && !info.hello, ...batch }),
        signal: AbortSignal.timeout(35_000),
      });
    } catch {
      await setStatus({ error: "Sem conexão com o MED.IA. Tentando de novo." });
      return;
    }
    if (res.status === 401) {
      await chrome.storage.local.remove(["token", "clinica"]);
      queue = { results: [], messages: [], statuses: [] };
      await saveQueue();
      await setStatus({ state: "desconectado", error: "Esta conexão foi encerrada no MED.IA. Digite um código novo." });
      return;
    }
    if (!res.ok) {
      // 400: algum item é inválido. Passa a mandar um por vez, e só o que for recusado sozinho é descartado.
      const alone = size === 1;
      failures = res.status === 400 ? Math.max(failures + 1, 5) : failures + 1;
      if (alone && (res.status === 400 || failures >= 10)) {
        console.warn("[MED.IA] descartado pelo servidor", res.status);
        await drop();
        failures = 5; // segue um por vez até o servidor aceitar
      }
      await setStatus({ error: "O MED.IA não respondeu. Tentando de novo." });
      return;
    }

    const data = await res.json();
    failures = 0;
    await drop();
    if (data.state === "conectado") {
      info.hello = true;
      if (data.since) port.postMessage({ cmd: "backfill", since: data.since });
      if (data.outbox.length) {
        lastActivity = Date.now();
        port.postMessage({ cmd: "send", items: data.outbox });
      }
    }
    await setStatus({ state: data.state, phone: info.phone, error: null });
    more = queue.results.length > 0 || (on && queue.messages.length + queue.statuses.length > 0);
  } catch (e) {
    console.warn("[MED.IA] sincronização", e);
  } finally {
    busy = false;
    if (more) sync();
  }
}

function loop() {
  clearTimeout(timer);
  if (!ports.size) return;
  for (const port of ports.keys()) port.postMessage({ cmd: "state" });
  setTimeout(sync, 300); // dá tempo de a página responder
  timer = setTimeout(loop, Date.now() - lastActivity > IDLE_AFTER_MS ? IDLE_MS : FAST_MS);
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "whatsapp") return;
  const info = { state: null, phone: null, hello: false };
  ports.set(port, info);
  // Aba descartada para economizar memória deixaria a clínica fora do ar.
  if (port.sender?.tab?.id) chrome.tabs.update(port.sender.tab.id, { autoDiscardable: false }).catch(() => {});

  port.onMessage.addListener((m) => {
    if (m.kind === "state") {
      if (m.state !== "conectado" || m.phone !== info.phone) info.hello = false;
      Object.assign(info, { state: m.state, phone: m.phone });
    }
    if (m.kind === "message") add("messages", m.message);
    if (m.kind === "result") add("results", m.result);
    if (m.kind === "status") add("statuses", m.status);
    if (m.kind === "no_phone") setStatus({ hidden: true });
  });
  port.onDisconnect.addListener(() => {
    ports.delete(port);
    if (!ports.size) setStatus({ state: "fechado" });
  });
  loop();
});

/** Popup: conectar com o código e desconectar. */
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  // Só a página da própria extensão manda aqui, nunca a do WhatsApp.
  if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return;
  if (m.cmd === "pair") {
    fetch(`${SITE}/api/whatsapp/web/conectar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: m.code }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return reply({ error: data.error || "O MED.IA não respondeu. Tente de novo." });
        queue = { results: [], messages: [], statuses: [] };
        await saveQueue();
        for (const p of ports.values()) p.hello = false;
        await chrome.storage.local.set({ token: data.token, clinica: data.clinica });
        await setStatus({ state: ports.size ? "aguardando" : "fechado", error: null });
        loop();
        reply({ ok: true });
      })
      .catch(() => reply({ error: "Sem conexão com o MED.IA." }));
    return true;
  }
  if (m.cmd === "unpair") {
    chrome.storage.local.remove(["token", "clinica"]).then(async () => {
      queue = { results: [], messages: [], statuses: [] };
      await saveQueue();
      await setStatus({ state: "desconectado", error: null });
      reply({ ok: true });
    });
    return true;
  }
});
