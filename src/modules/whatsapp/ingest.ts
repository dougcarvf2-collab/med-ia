import "server-only";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { phoneVariants, statusAdvances, type InboundMessage, type StatusUpdate } from "./webhook";
import { isOptOutReply } from "@/modules/campanhas/schema";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Grava uma mensagem recebida: acha a clínica pelo número, acha ou cria o contato,
 * acha ou abre a conversa e registra a mensagem. Repetições da Meta são ignoradas.
 */
export async function ingestMessage(db: Admin, m: InboundMessage): Promise<"ok" | "duplicate" | "unknown_number"> {
  const { data: account } = await db
    .from("whatsapp_accounts")
    .select("organization_id,status")
    .eq("phone_number_id", m.phoneNumberId)
    .maybeSingle();
  if (!account || account.status !== "active") return "unknown_number";
  const org = account.organization_id as string;

  const { data: dup } = await db.from("messages").select("id").eq("wa_message_id", m.waMessageId).maybeSingle();
  if (dup) return "duplicate";

  // Contato
  const variants = phoneVariants(m.from);
  let { data: contact } = await db
    .from("contacts")
    .select("id,status,opt_out")
    .eq("organization_id", org)
    .in("phone", variants)
    .limit(1)
    .maybeSingle();
  if (!contact) {
    const profile = m.name?.trim() ?? "";
    const name = (profile.length >= 2 ? profile : `WhatsApp ${m.from.slice(-4)}`).slice(0, 120);
    const created = await db
      .from("contacts")
      .insert({ organization_id: org, name, phone: m.from, source: "whatsapp", created_by: null })
      .select("id,status,opt_out")
      .single();
    if (created.error) {
      // corrida com outro webhook do mesmo número
      const again = await db
        .from("contacts")
        .select("id,status,opt_out")
        .eq("organization_id", org)
        .in("phone", variants)
        .limit(1)
        .single();
      contact = again.data;
    } else contact = created.data;
  }
  if (!contact) throw new Error("contact_upsert_failed");

  // Conversa aberta (ou nova)
  let { data: conv } = await db
    .from("conversations")
    .select("id,unread_count")
    .eq("contact_id", contact.id)
    .eq("status", "open")
    .maybeSingle();
  if (!conv) {
    const created = await db
      .from("conversations")
      .insert({ organization_id: org, contact_id: contact.id })
      .select("id,unread_count")
      .single();
    if (created.error) {
      const again = await db
        .from("conversations")
        .select("id,unread_count")
        .eq("contact_id", contact.id)
        .eq("status", "open")
        .single();
      conv = again.data;
    } else conv = created.data;
  }
  if (!conv) throw new Error("conversation_upsert_failed");

  const ins = await db.from("messages").insert({
    organization_id: org,
    conversation_id: conv.id,
    direction: "in",
    kind: m.kind,
    body: m.body,
    wa_message_id: m.waMessageId,
    status: "received",
    created_at: m.at.toISOString(),
  });
  if (ins.error) {
    if (ins.error.code === "23505") return "duplicate";
    throw new Error("message_insert_failed");
  }

  await db
    .from("conversations")
    .update({
      last_message_at: m.at.toISOString(),
      last_inbound_at: m.at.toISOString(),
      last_preview: m.body.slice(0, 140),
      unread_count: (conv.unread_count ?? 0) + 1,
    })
    .eq("id", conv.id);

  // "SAIR", "PARAR"…: o contato deixa de receber campanhas (a conversa segue normal).
  if (m.kind === "text" && !contact.opt_out && isOptOutReply(m.body)) {
    await db.from("contacts").update({ opt_out: true }).eq("id", contact.id);
  }

  // Contato novo ou inativo que escreve passa a "Em atendimento".
  if (contact.status === "novo" || contact.status === "inativo") {
    await db.from("contacts").update({ status: "em_atendimento" }).eq("id", contact.id);
  }
  return "ok";
}

export async function applyStatus(db: Admin, s: StatusUpdate) {
  const { data: msg } = await db.from("messages").select("id,status").eq("wa_message_id", s.waMessageId).maybeSingle();
  if (!msg || !statusAdvances(msg.status, s.status)) return;
  await db.from("messages").update({ status: s.status, error: s.error }).eq("id", msg.id);
}
