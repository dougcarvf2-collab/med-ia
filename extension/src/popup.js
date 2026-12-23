const $ = (id) => document.getElementById(id);
const STATE = {
  conectado: "Conectado. Deixe a aba do WhatsApp Web aberta.",
  desconectado: "Entre no WhatsApp Web com o número da clínica.",
  aguardando: "Conectando ao WhatsApp Web…",
  fechado: "O WhatsApp Web está fechado. Abra a aba (ou recarregue, se já estava aberta).",
  numero_diferente: "O número aberto no WhatsApp Web não é o conectado. Abra o número certo ou gere um código novo.",
  numero_em_uso: "Esse número já está conectado a outra clínica.",
};

async function render() {
  const { token, clinica } = await chrome.storage.local.get(["token", "clinica"]);
  const { status = {} } = await chrome.storage.session.get("status");
  $("pair").hidden = Boolean(token);
  $("on").hidden = !token;
  $("clinic").textContent = clinica || "";
  $("state").textContent = (STATE[status.state] || STATE.fechado) + (status.state === "conectado" && status.phone ? ` Número: +${status.phone}.` : "");
  $("state").className = status.state === "conectado" ? "ok" : "warn";
  const error = status.error || (status.hidden ? "Algumas conversas não mostram o telefone e ficaram só no WhatsApp." : "");
  $("error").textContent = error;
  $("error").hidden = !error;
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const button = e.target.querySelector("button");
  button.disabled = true;
  const r = await chrome.runtime.sendMessage({ cmd: "pair", code: $("code").value });
  button.disabled = false;
  await render();
  if (r?.error) {
    $("error").textContent = r.error;
    $("error").hidden = false;
  }
});
$("open").addEventListener("click", () => chrome.tabs.create({ url: "https://web.whatsapp.com/" }));
$("unpair").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ cmd: "unpair" });
  render();
});
chrome.storage.onChanged.addListener(render);
render();
