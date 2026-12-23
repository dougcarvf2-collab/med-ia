// Roda antes da biblioteca WA-JS. Desliga a telemetria e o serviço externo de prévia de links:
// nada do WhatsApp da clínica vai para terceiros.
// Guarda o que outra extensão tenha deixado na página, para page.js devolver depois.
window.__mediaPrev = { WPP: window.WPP, WPPConfig: window.WPPConfig };
window.WPPConfig = {
  deviceName: false,
  disableGoogleAnalytics: true,
  googleAnalyticsId: null,
  linkPreviewApiServers: [],
  sendStatusToDevice: false,
  syncAllStatus: false,
};
