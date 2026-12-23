// Roda dentro da página do WhatsApp Web. Lê mensagens novas e envia as que o MED.IA pedir.
// Só conversas individuais: grupos, canais e status são ignorados.
(() => {
  const WA = window.WPP;
  // Outra extensão (ex.: um CRM) pode usar a mesma biblioteca: devolve o que era dela.
  const prev = window.__mediaPrev || {};
  delete window.__mediaPrev;
  if (prev.WPP) window.WPP = prev.WPP;
  if (prev.WPPConfig) window.WPPConfig = prev.WPPConfig;
  if (!WA) return;

  const TYPES = new Set([
    "chat", "image", "video", "audio", "ptt", "document", "sticker", "location", "vcard", "multi_vcard",
    "list_response", "buttons_response", "template_button_reply",
  ]);
  const TEXT_TYPES = new Set(["chat", "list_response", "buttons_response", "template_button_reply"]);

  const post = (data) => window.postMessage({ from: "media-page", ...data }, location.origin);
  const seen = new Set(); // mensagens já repassadas
  const own = new Set(); // mensagens enviadas pelo próprio MED.IA: já estão no histórico
  const waiting = new Map(); // avisos de entrega que chegaram antes do resultado do envio

  /** "true_5511999999999@c.us_ABC" → { fromMe, remote, id } */
  function readKey(id) {
    const s = typeof id === "string" ? id : id?._serialized || String(id);
    const [fromMe, remote, hash] = s.split("_");
    return remote && hash ? { fromMe: fromMe === "true", remote, id: hash } : null;
  }
  const isPerson = (remote) => /@(c\.us|lid)$/.test(remote);

  /** Telefone de um contato. O WhatsApp às vezes usa um código interno (@lid) no lugar do número. */
  async function phoneOf(remote) {
    if (remote.endsWith("@c.us")) return remote.split("@")[0].split(":")[0];
    const entry = await WA.contact.getPnLidEntry(remote).catch(() => null);
    return entry?.phoneNumber?.id || null;
  }
  const ackStatus = (ack) => (ack >= 3 ? "read" : ack === 2 ? "delivered" : ack < 0 ? "failed" : "sent");

  function connected() {
    try {
      return Boolean(WA.conn.isMainReady());
    } catch {
      return false;
    }
  }
  async function reportState() {
    const ready = connected();
    const me = ready ? WA.conn.getMyUserId()?.toString() : null;
    const phone = me ? await phoneOf(me) : null;
    post({ kind: "state", state: ready && phone ? "conectado" : "desconectado", phone });
  }

  async function forward(msg) {
    const key = readKey(msg.id);
    if (!key || !isPerson(key.remote) || !TYPES.has(msg.type) || seen.has(key.id) || own.has(key.id)) return;
    seen.add(key.id);
    const phone = await phoneOf(key.remote);
    if (!phone || !/^[1-9]\d{7,14}$/.test(phone)) {
      if (phone === null) post({ kind: "no_phone" });
      return;
    }
    const isText = TEXT_TYPES.has(msg.type);
    post({
      kind: "message",
      message: {
        waId: key.id,
        fromMe: key.fromMe,
        phone,
        name: key.fromMe ? null : msg.notifyName || null,
        at: msg.t,
        type: isText ? "chat" : msg.type,
        // Em mídia, "body" é a miniatura: só a legenda interessa.
        text: (isText ? msg.body : msg.caption) || null,
        status: key.fromMe ? ackStatus(msg.ack ?? 1) : null,
      },
    });
  }

  /** Mensagens que chegaram enquanto o WhatsApp Web estava fechado. */
  async function backfill(since) {
    const chats = (await WA.chat.list({ onlyUsers: true })).filter((c) => c.t >= since).slice(0, 200);
    const found = [];
    for (const c of chats) {
      const list = await WA.chat.getMessages(c.id.toString(), { count: 50 }).catch(() => []);
      found.push(...list.filter((m) => m.t >= since));
    }
    found.sort((a, b) => a.t - b.t);
    for (const m of found) await forward(m).catch(() => {});
  }

  async function send(item) {
    let waId = null;
    let result;
    try {
      let wid = null;
      for (const phone of item.to) {
        // Confere com o WhatsApp a forma certa do número (com ou sem o 9).
        const found = await WA.contact.queryWidExists(`${phone}@c.us`);
        if (found?.wid) {
          wid = found.wid.toString();
          break;
        }
      }
      if (!wid) throw new Error("Esse número não tem WhatsApp.");
      const key = await WA.chat.generateMessageID(wid);
      waId = readKey(key).id;
      own.add(waId);
      const r = await WA.chat.sendTextMessage(wid, item.body, {
        messageId: key,
        linkPreview: false,
        detectMentioned: false,
      });
      const code = r?.sendMsgResult?.messageSendResult;
      if (code && code !== "OK") throw new Error(`O WhatsApp recusou o envio (${code}).`);
      result = { id: item.id, ok: true, waId, error: null };
    } catch (e) {
      result = { id: item.id, ok: false, waId, error: String(e?.message || e).slice(0, 200) };
    }
    post({ kind: "result", result });
    if (waId) {
      const late = waiting.get(waId);
      waiting.set(waId, "done");
      if (late && result.ok) post({ kind: "status", status: { waId, status: late } });
    }
  }

  // Uma mensagem por vez. Se uma travar, as outras seguem depois de 30s; o resultado dela ainda vale.
  let chain = Promise.resolve();
  const enqueue = (item) => {
    chain = chain.then(() => Promise.race([send(item), new Promise((r) => setTimeout(r, 30_000))]));
  };

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.from !== "media-bridge") return;
    if (e.data.cmd === "state") reportState();
    if (e.data.cmd === "send") e.data.items.forEach(enqueue);
    if (e.data.cmd === "backfill") backfill(e.data.since).catch((err) => console.warn("[MED.IA] backfill", err));
  });

  WA.on("chat.new_message", (msg) => forward(msg).catch((err) => console.warn("[MED.IA] mensagem", err)));
  WA.on("chat.msg_ack_change", ({ ack, ids }) => {
    if (ack === 0 || ack === 1) return; // "enviada" já vem no resultado
    for (const raw of ids) {
      const key = readKey(raw);
      if (!key?.fromMe || !isPerson(key.remote)) continue;
      const status = ackStatus(ack);
      if (own.has(key.id) && waiting.get(key.id) !== "done") waiting.set(key.id, status);
      else post({ kind: "status", status: { waId: key.id, status } });
    }
  });
  for (const ev of ["conn.main_ready", "conn.logout", "conn.require_auth"]) WA.on(ev, reportState);
})();
