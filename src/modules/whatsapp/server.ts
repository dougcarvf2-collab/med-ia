import "server-only";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { chatsInput, contactsInput, importChats, importContacts } from "./history";
import { labelsInput, saveLabels } from "./labels";
import { syncInput, workerToken } from "./web";
import { syncExtension } from "./web-sync";

/**
 * WhatsApp pelo servidor: o conector (pasta connector/, processo sempre ligado) mantém o número
 * conectado e troca mensagens por aqui, com as mesmas regras da extensão.
 */
type Admin = ReturnType<typeof createAdminClient>;

export const workerInput = z.object({
  worker: z.string().uuid(),
  /** O conector está desligando: aceita o que ele traz e não entrega mais nada para enviar. */
  drain: z.boolean().default(false),
  // Conferido por clínica, para um item inválido não travar as outras.
  items: z.array(z.object({ org: z.string().uuid(), input: z.unknown() })).max(20),
});

/** O conector também manda as etiquetas, as conversas e a agenda que já estavam no celular. */
const workerSync = syncInput.extend({ labels: labelsInput.optional(), chats: chatsInput.optional(), contacts: contactsInput.optional() });

export function isWorker(header: string | null): boolean {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !header?.startsWith("Bearer ")) return false;
  const expected = Buffer.from(workerToken(key));
  const got = Buffer.from(header.slice(7));
  return got.length === expected.length && timingSafeEqual(got, expected);
}

async function syncOne(db: Admin, worker: string, org: string, raw: unknown, drain: boolean) {
  const parsed = workerSync.safeParse(raw);
  if (!parsed.success) return { error: "bad_request" as const };
  const { data: conn, error } = await db
    .from("whatsapp_web_connections")
    .select("organization_id,phone,state,last_seen_at,synced_at,paired_at")
    .eq("organization_id", org)
    .eq("mode", "servidor")
    .eq("lease_worker", worker)
    .gt("lease_until", new Date().toISOString())
    .is("stop_requested_at", null)
    .maybeSingle();
  if (error) throw new Error("connection_lookup_failed");
  if (!conn) return { error: "lease_lost" as const };
  if (!conn.paired_at && parsed.data.state !== "conectado") return { state: "aguardando", outbox: [] };

  const { labels, chats, contacts, ...input } = parsed.data;
  const { state, outbox } = await syncExtension(db, conn, input, { outbox: !drain, allChats: true });
  if (!conn.paired_at && state === "conectado") {
    const { error: pairError } = await db
      .from("whatsapp_web_connections")
      .update({ paired_at: new Date().toISOString(), qr: null, qr_until: null })
      .eq("organization_id", org)
      .is("stop_requested_at", null);
    if (pairError) throw new Error("pair_save_failed");
  }
  // Falha nas etiquetas ou nas conversas antigas não segura as mensagens: o conector manda de novo depois.
  const on = state === "conectado";
  return {
    state,
    outbox,
    ...(labels ? { labels: on && (await saveLabels(db, org, labels)) } : {}),
    ...(chats ? { chats: on && (await importChats(db, org, chats)) } : {}),
    ...(contacts ? { contacts: on && (await importContacts(db, org, contacts)) } : {}),
  };
}

export async function syncWorker(db: Admin, input: z.infer<typeof workerInput>) {
  const results = await Promise.all(
    input.items.map(async ({ org, input: raw }) => {
      try {
        return [org, await syncOne(db, input.worker, org, raw, input.drain)] as const;
      } catch (e) {
        // O conector tenta de novo; o que já foi gravado é ignorado na repetição.
        console.error("whatsapp_server_sync_failed", (e as Error).message);
        return [org, { error: "retry" as const }] as const;
      }
    }),
  );
  return Object.fromEntries(results);
}
