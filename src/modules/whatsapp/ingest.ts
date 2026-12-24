import "server-only";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { phoneVariants, statusAdvances, type InboundMessage, type StatusUpdate } from "./webhook";
import { PROVISIONAL_NAME, contactName } from "./history";
import { isOptOutReply } from "@/modules/campanhas/schema";

type Admin = ReturnType<typeof createAdminClient>;

/** Mensagem vinda da API oficial: acha a clínica pelo número e registra. */
export async function ingestMessage(db: Admin, m: InboundMessage): Promise<"ok" | "duplicate" | "unknown_number"> {
  const { data: account } = await db
    .from("whatsapp_accounts")
    .select("organization_id,status")
    .eq("phone_number_id", m.phoneNumberId)
    .maybeSingle();
  if (!account || account.status !== "active") return "unknown_number";
  return recordInbound(db, account.organization_id as string, m);
}

/** A equipe apagou a conversa com esta mensagem: o celular pode mandá-la de novo, mas ela não volta. */
async function removed(db: Admin, org: string, waMessageId: string) {
  const { data } = await db.rpc("message_removed", { p_org: org, p_wa_id: waMessageId });
  return data === true;
}

/**
 * Grava uma mensagem recebida na clínica: acha ou cria o contato, acha ou abre a conversa
 * e registra a mensagem. Repetições são ignoradas.
 */
export async function recordInbound(
  db: Admin,
  org: string,
  m: Omit<InboundMessage, "phoneNumberId">,
  channel: "cloud" | "web" = "cloud",
): Promise<"ok" | "duplicate"> {
  const { data: dup } = await db.from("messages").select("id").eq("wa_message_id", m.waMessageId).maybeSingle();
  if (dup || (await removed(db, org, m.waMessageId))) return "duplicate";

  // Contato
  const variants = phoneVariants(m.from);
  let { data: contact } = await db
    .from("contacts")
    .select("id,name")
    .eq("organization_id", org)
    .in("phone", variants)
    .limit(1)
    .maybeSingle();
  const { name, provisional } = contactName(m.name, m.from);
  if (contact && !provisional && PROVISIONAL_NAME.test(contact.name)) {
    await db.from("contacts").update({ name }).eq("id", contact.id);
  }
  if (!contact) {
    const created = await db
      .from("contacts")
      .insert({ organization_id: org, name, phone: m.from, source: "whatsapp", created_by: null })
      .select("id,name")
      .single();
    if (created.error) {
      // corrida com outro webhook do mesmo número
      const again = await db
        .from("contacts")
        .select("id,name")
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
    .select("id")
    .eq("contact_id", contact.id)
    .eq("status", "open")
    .maybeSingle();
  if (!conv) {
    const created = await db
      .from("conversations")
      .insert({ organization_id: org, contact_id: contact.id })
      .select("id")
      .single();
    if (created.error) {
      const again = await db
        .from("conversations")
        .select("id")
        .eq("contact_id", contact.id)
        .eq("status", "open")
        .single();
      conv = again.data;
    } else conv = created.data;
  }
  if (!conv) throw new Error("conversation_upsert_failed");

  // Mensagem, não lidas, pedido de "SAIR" e situação entram juntos: se algo falhar, a repetição refaz tudo.
  const { data: saved, error } = await db.rpc("record_inbound_message", {
    p_org: org,
    p_conv: conv.id,
    p_kind: m.kind,
    p_body: m.body,
    p_wa_id: m.waMessageId,
    p_channel: channel,
    p_at: m.at.toISOString(),
    p_opt_out: m.kind === "text" && isOptOutReply(m.body),
  });
  if (error) throw new Error("message_insert_failed");
  if (!saved) return "duplicate";
  return "ok";
}

/**
 * Mensagem que a equipe mandou pelo próprio celular ou WhatsApp Web, fora do MED.IA.
 * Pela extensão, só entra se o destinatário já é contato; pelo servidor (allChats), abre a conversa também.
 */
export async function recordOutbound(
  db: Admin,
  org: string,
  m: {
    waMessageId: string;
    to: string;
    name?: string | null;
    at: Date;
    kind: "text" | "unsupported";
    body: string;
    status: string;
  },
  allChats = false,
): Promise<"ok" | "duplicate" | "not_contact"> {
  if (await removed(db, org, m.waMessageId)) return "duplicate";
  const find = () =>
    db
      .from("contacts")
      .select("id")
      .eq("organization_id", org)
      .in("phone", phoneVariants(m.to))
      .limit(1)
      .maybeSingle();
  let { data: contact } = await find();
  const isNew = !contact;
  if (!contact) {
    if (!allChats) return "not_contact";
    const { data } = await db
      .from("contacts")
      .insert({
        organization_id: org,
        name: contactName(m.name, m.to).name,
        phone: m.to,
        source: "whatsapp",
        created_by: null,
      })
      .select("id")
      .single();
    contact = data ?? (await find()).data; // corrida com uma mensagem recebida do mesmo número
    if (!contact) throw new Error("contact_upsert_failed");
  }

  const at = m.at.toISOString();
  // Conversa aberta; senão, a mais recente.
  let { data: conv } = await db
    .from("conversations")
    .select("id,last_message_at")
    .eq("contact_id", contact.id)
    .order("status")
    .order("last_message_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!conv) {
    const created = await db
      .from("conversations")
      .insert({ organization_id: org, contact_id: contact.id, status: isNew ? "open" : "closed", last_message_at: at })
      .select("id,last_message_at")
      .single();
    conv = created.data;
  }
  if (!conv) throw new Error("conversation_upsert_failed");

  const ins = await db.from("messages").insert({
    organization_id: org,
    conversation_id: conv.id,
    direction: "out",
    kind: m.kind,
    body: m.body,
    wa_message_id: m.waMessageId,
    status: m.status,
    channel: "web",
    created_at: at,
  });
  if (ins.error) {
    if (ins.error.code === "23505") return "duplicate";
    throw new Error("message_insert_failed");
  }
  // Responder pelo celular também tira a conversa das não lidas.
  if (Date.parse(at) >= Date.parse(conv.last_message_at)) {
    await db
      .from("conversations")
      .update({ last_message_at: at, last_preview: m.body.slice(0, 140), unread_count: 0 })
      .eq("id", conv.id);
  }
  return "ok";
}

export async function applyStatus(db: Admin, s: StatusUpdate) {
  const { data: msg } = await db.from("messages").select("id,status").eq("wa_message_id", s.waMessageId).maybeSingle();
  if (!msg || !statusAdvances(msg.status, s.status)) return;
  await db.from("messages").update({ status: s.status, error: s.error }).eq("id", msg.id);
}
