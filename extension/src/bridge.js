// Ponte entre a página do WhatsApp Web e o service worker da extensão. Não guarda nada.
(() => {
  let port;
  const connect = () => {
    try {
      port = chrome.runtime.connect({ name: "whatsapp" });
    } catch {
      return; // extensão atualizada ou removida: só recarregando a aba
    }
    port.onMessage.addListener((m) => window.postMessage({ from: "media-bridge", ...m }, location.origin));
    // O Chrome encerra o service worker de tempos em tempos: reconectar o acorda.
    port.onDisconnect.addListener(() => setTimeout(connect, 500));
  };
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.from !== "media-page") return;
    const { from, ...data } = e.data;
    try {
      port?.postMessage(data);
    } catch {
      // porta caiu agora; a mensagem volta na busca de mensagens perdidas
    }
  });
  connect();
})();
