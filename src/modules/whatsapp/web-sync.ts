import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { answerWaiting } from "@/modules/ai-engine/runner";
import { queueNextCampaignMessage, refreshWebCampaigns } from "@/modules/campanhas/runner";
import { applyStatus, recordInbound, recordOutbound } from "./ingest";
import { phoneVariants } from "./webhook";
import {
  cleanPairCode,
  hashSecret,
  messageDate,
  newToken,
  webBody,
  webMessageId,
  type SyncInput,
  type WebConnection,
} from "./web";

type Admin = ReturnType<typeof createAdminClient>;
type Connection = {
  organization_id: string;
  phone: string | null;
  state: string;
  last_seen_at: string | null;
  synced_at: string | null;
};

/** Troca o código digitado na extensão por um token. O código vale uma vez; o token antigo para de valer. */
export async function pairExtension(db: Admin, rawCode: unknown) {
  const code = cleanPairCode(rawCode);
  if (code.length !== 10) return null;
  const token = newToken();
  const now = new Date().toISOString();
  const { data } = await db
    .from("whatsapp_web_connections")
    .update({
      token_hash: hashSecret(token),
      pair_code_hash: null,
      pair_expires_at: null,
      paired_at: now,
      phone: null,
      state: "aguardando",
      last_seen_at: null,
      synced_at: null,
      updated_at: now,
    })
    .eq("pair_code_hash", hashSecret(code))
    .eq("mode", "extensao")
    .gt("pair_expires_at", now)
    .select("organization_id,organizations(name)")
    .maybeSingle();
  if (!data) return null;
  return { token, clinica: (data.organizations as unknown as { name: string } | null)?.name ?? "Clínica" };
}

/** Clínica dona do token, ou null. */
export async function connectionByToken(db: Admin, header: string | null): Promise<Connection | null> {
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  if (token.length < 40 || token.length > 100) return null;
  const { data, error } = await db
    .from("whatsapp_web_connections")
    .select("organization_id,phone,state,last_seen_at,synced_at,organizations!inner(status)")
    .eq("token_hash", hashSecret(token))
    .eq("organizations.status", "active")
    .maybeSingle();
  // Banco fora do ar não é token inválido: a extensão apagaria a conexão à toa.
  if (error) throw new Error("connection_lookup_failed");
  return data as unknown as Connection | null;
}

/** Decide a situação da conexão a partir do número que está aberto no WhatsApp Web. */
async function resolveState(db: Admin, conn: Connection, input: SyncInput): Promise<WebConnection["state"]> {
  if (input.state !== "conectado" || !input.phone) return "desconectado";
  if (conn.phone) return phoneVariants(conn.phone).includes(input.phone) ? "conectado" : "numero_diferente";
  const { error } = await db
    .from("whatsapp_web_connections")
    .update({ phone: input.phone })
    .eq("organization_id", conn.organization_id);
  if (!error) return "conectado";
  if (error.code === "23505") return "numero_em_uso";
  throw new Error("phone_save_failed");
}

/**
 * Uma troca com a extensão (ou com o conector do servidor): grava resultados de envio, mensagens e avisos de leitura,
 * e devolve o que falta enviar. Repetir a mesma troca não duplica nada.
 */
export async function syncExtension(
  db: Admin,
  conn: Connection,
  input: SyncInput,
  /** allChats: mensagem mandada pelo celular também abre conversa com quem ainda não é contato. */
  opts: { outbox: boolean; allChats?: boolean } = { outbox: true },
) {
  const org = conn.organization_id;
  const state = await resolveState(db, conn, input);

  // O resultado de um envio já feito vale mesmo que o WhatsApp tenha caído depois.
  for (const r of input.results) {
    const done = (patch: Record<string, unknown>) =>
      db
        .from("messages")
        .update(patch)
        .eq("organization_id", org)
        .eq("channel", "web")
        .eq("id", r.id)
        .not("claimed_at", "is", null)
        .in("status", ["queued", "failed"]);
    const patch = r.ok
      ? { status: "sent", error: null, ...(r.waId ? { wa_message_id: webMessageId(org, true, r.waId) } : {}) }
      : { status: "failed", error: r.error || "O WhatsApp Web não conseguiu enviar." };
    const { error } = await done(patch);
    if (error?.code === "23505") await done({ status: "sent", error: null });
    else if (error) throw new Error("result_save_failed");
  }

  if (input.results.length) await refreshWebCampaigns(db, org);

  if (state === "conectado") {
    for (const m of input.messages) {
      const waMessageId = webMessageId(org, m.fromMe, m.waId);
      const { kind, body } = webBody(m);
      const at = messageDate(m.at);
      if (m.fromMe) {
        await recordOutbound(
          db,
          org,
          { waMessageId, to: m.phone, name: m.name ?? null, at, kind, body, status: m.status ?? "sent" },
          opts.allChats,
        );
      } else {
        await recordInbound(db, org, { waMessageId, from: m.phone, name: m.name ?? null, at, kind, body }, "web");
      }
    }
    for (const s of input.statuses) {
      await applyStatus(db, {
        waMessageId: webMessageId(org, true, s.waId),
        status: s.status,
        at: new Date(),
        error: s.status === "failed" ? "O WhatsApp não entregou a mensagem." : null,
      });
    }
  }

  // Grava "visto por último" só quando muda algo ou a cada 20s, para não escrever a cada troca.
  const now = Date.now();
  if (state !== conn.state || !conn.last_seen_at || now - Date.parse(conn.last_seen_at) > 20_000) {
    const iso = new Date(now).toISOString();
    await db
      .from("whatsapp_web_connections")
      .update({ state, last_seen_at: iso, updated_at: iso, ...(state === "conectado" ? { synced_at: iso } : {}) })
      .eq("organization_id", org);
  }

  if (state !== "conectado" || !opts.outbox) return { state, outbox: [], since: null };

  await queueNextCampaignMessage(db, org);
  const { error: scheduleError } = await db.rpc("queue_scheduled_messages", { p_org: org });
  if (scheduleError) console.error("scheduled_queue_failed", scheduleError.code);
  const { error: automationError } = await db.rpc("run_automations", { p_org: org });
  if (automationError) console.error("automations_failed", automationError.code);
  // Depois da resposta: escrever leva alguns segundos e não pode segurar a troca de mensagens.
  after(() => answerWaiting(db, org));
  const { data, error } = await db.rpc("claim_web_outbox", { p_org: org, p_limit: 5 });
  if (error) throw new Error("outbox_failed");
  return {
    state,
    outbox: ((data ?? []) as { id: number; phone: string; body: string }[]).map((m) => ({
      id: m.id,
      to: phoneVariants(m.phone),
      body: m.body,
    })),
    // Mensagens perdidas enquanto o WhatsApp Web estava fechado: no máximo 3 dias, com 2 minutos de folga.
    since:
      input.hello && conn.synced_at
        ? Math.floor(Math.max(Date.parse(conn.synced_at) - 120_000, now - 3 * 86_400_000) / 1000)
        : null,
  };
}
