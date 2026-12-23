import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createApi } from "./api.ts";
import { Vault } from "./crypto.ts";
import { Supervisor } from "./supervisor.ts";
import { log } from "./types.ts";

// Conector do WhatsApp: processo sempre ligado que mantém o número de cada clínica conectado.
// Não recebe chamadas de fora; busca trabalho no banco e entrega as mensagens ao site.
const env = process.env;
const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  log("missing_env");
  process.exit(1);
}
// O endereço precisa ser o de produção: é para lá que vai a senha do conector.
const own = env.NEXT_PUBLIC_SITE_URL?.trim();
const site =
  own && !(env.VERCEL_REGION && /localhost|127\.0\.0\.1/.test(own))
    ? new URL(own).origin
    : `https://${env.VERCEL_PROJECT_PRODUCTION_URL || "med-ia-neon.vercel.app"}`;

const supervisor = new Supervisor({
  api: createApi({ supabaseUrl, serviceKey, site, worker: randomUUID() }),
  vault: new Vault(env.WHATSAPP_SESSION_KEY?.trim() || serviceKey),
});

createServer((req, res) => {
  res.statusCode = req.url !== "/health" ? 404 : supervisor.healthy ? 200 : 503;
  res.end();
}).listen(Number(env.CONNECTOR_PORT) || 8080);

let leaving = false;
for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    if (leaving) return;
    leaving = true;
    supervisor.shutdown().finally(() => process.exit(0));
  });
}
// Uma falha solta da biblioteca não derruba as outras clínicas.
process.on("unhandledRejection", (e) => log("unhandled", undefined, { error: String((e as Error)?.message).slice(0, 80) }));

const memory = () => log("memory", undefined, { rssMb: Math.round(process.memoryUsage().rss / 1e6), sessions: supervisor.size });
setInterval(memory, 10 * 60_000).unref();
log("started", undefined, { site });
void supervisor.run();
