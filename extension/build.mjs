// Monta a extensão: extension/dist (para carregar no Chrome) e public/extensao/media-whatsapp.zip (download).
// Roda sozinho antes de "next build". O endereço do MED.IA entra aqui, na montagem.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { zip } from "./zip.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");
const lib = createRequire(import.meta.url).resolve("@wppconnect/wa-js");

export function siteOf(env) {
  const own = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (own && !(env.VERCEL && /localhost|127\.0\.0\.1/.test(own))) return new URL(own).origin;
  if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}
const site = siteOf(process.env);

rmSync(dist, { recursive: true, force: true });
cpSync(join(here, "src"), dist, { recursive: true });
for (const f of ["manifest.json", "background.js"]) {
  const p = join(dist, f);
  writeFileSync(p, readFileSync(p, "utf8").replaceAll("__SITE__", site));
}
cpSync(lib, join(dist, "wa-js.js"));
cpSync(join(dirname(lib), "../LICENSE"), join(dist, "wa-js.LICENSE.txt"));

const out = join(here, "../public/extensao");
mkdirSync(out, { recursive: true });
const files = readdirSync(dist).sort();
writeFileSync(
  join(out, "media-whatsapp.zip"),
  zip(files.map((f) => ({ name: `media-whatsapp/${f}`, data: readFileSync(join(dist, f)) }))),
);
console.log(`Extensão montada para ${site} (${files.length} arquivos)`);
