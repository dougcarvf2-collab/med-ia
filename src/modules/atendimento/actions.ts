"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrgSession } from "@/core/auth/session";
import { audit } from "@/core/audit";
import type { FormState } from "@/core/auth/actions";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { createClient } from "@/infrastructure/supabase/server";
import { normalizePhone } from "@/modules/crm/schema";
import { whatsappChannel } from "@/modules/whatsapp/channel";
import { checkConnection, sendText } from "@/modules/whatsapp/client";
import { PAIR_MINUTES, hashSecret, newPairCode, showPairCode } from "@/modules/whatsapp/web";
import { windowOpen } from "@/modules/whatsapp/webhook";

const uuid = z.string().uuid();
const done = () => revalidatePath("/atendimento");

/**
 * Responde ao paciente. Pelo WhatsApp Web, a mensagem entra na fila e a extensão envia em segundos.
 * Pela API oficial, só dentro da janela de 24h (regra da Meta).
 */
export async function sendReply(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("inbox:reply");
  const parsed = z
    .object({ id: uuid, body: z.string().trim().min(1, "Escreva a mensagem.").max(4096, "Mensagem longa demais.") })
    .safeParse({ id: form.get("id"), body: form.get("body") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  // Leitura com a sessão do usuário: o RLS garante que a conversa é da clínica dele.
  const supabase = await createClient();
  const { data: conv } = await supabase
    .from("conversations")
    .select("id,status,assignee_id,last_inbound_at,contact:contacts!inner(phone)")
    .eq("organization_id", s.org.id)
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!conv) return { error: "Conversa não encontrada." };
  if (conv.status !== "open") return { error: "Reabra a conversa para responder." };

  const admin = createAdminClient();
  const { channel } = await whatsappChannel(admin, s.org.id);
  if (!channel) return { error: "Conecte o WhatsApp da clínica em Configurações." };
  if (channel === "cloud" && !windowOpen(conv.last_inbound_at)) {
    return {
      error: "Passaram 24h da última mensagem do paciente. A Meta só permite mensagem de modelo aprovada (Etapa 08).",
    };
  }

  const { data: account } =
    channel === "cloud"
      ? await admin
          .from("whatsapp_accounts")
          .select("phone_number_id,access_token")
          .eq("organization_id", s.org.id)
          .maybeSingle()
      : { data: null };

  const { data: msg, error } = await admin
    .from("messages")
    .insert({
      organization_id: s.org.id,
      conversation_id: conv.id,
      direction: "out",
      kind: "text",
      body: parsed.data.body,
      status: "queued",
      channel,
      sender_id: s.userId,
    })
    .select("id")
    .single();
  if (error || !msg) return { error: "Não foi possível registrar a mensagem." };

  let failure: string | null = null;
  if (account) {
    const r = await sendText({
      phoneNumberId: account.phone_number_id,
      token: account.access_token,
      to: (conv.contact as unknown as { phone: string }).phone,
      body: parsed.data.body,
    });
    if (!r.ok) failure = r.error;
    await admin
      .from("messages")
      .update(r.ok ? { status: "sent", wa_message_id: r.waMessageId } : { status: "failed", error: r.error })
      .eq("id", msg.id);
  }
  await admin
    .from("conversations")
    .update({
      last_message_at: new Date().toISOString(),
      last_preview: parsed.data.body.slice(0, 140),
      unread_count: 0,
      ...(conv.assignee_id ? {} : { assignee_id: s.userId }),
    })
    .eq("id", conv.id);

  done();
  return failure ? { error: `A Meta recusou o envio: ${failure}` } : { ok: undefined };
}

async function updateConversation(orgId: string, id: string, patch: Record<string, unknown>) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("conversations")
    .update(patch)
    .eq("organization_id", orgId)
    .eq("id", id)
    .select("id");
  return { ok: !error && !!data?.length, code: error?.code, message: error?.message };
}

export async function assignConversation(form: FormData) {
  const s = await requireOrgSession("inbox:reply");
  const id = uuid.safeParse(form.get("id"));
  const raw = form.get("assignee");
  const to = raw === "" || raw === "none" ? null : uuid.safeParse(raw).data;
  if (!id.success || to === undefined) return;
  await updateConversation(s.org.id, id.data, { assignee_id: to });
  done();
}

export async function takeConversation(form: FormData) {
  const s = await requireOrgSession("inbox:reply");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  await updateConversation(s.org.id, id.data, { assignee_id: s.userId });
  done();
}

export async function setConversationStatus(form: FormData) {
  const s = await requireOrgSession("inbox:reply");
  const parsed = z
    .object({ id: uuid, status: z.enum(["open", "closed"]) })
    .safeParse({ id: form.get("id"), status: form.get("status") });
  if (!parsed.success) return;
  // Reabrir falha se o contato já tem outra conversa aberta (índice único): nada a fazer.
  await updateConversation(s.org.id, parsed.data.id, {
    status: parsed.data.status,
    ...(parsed.data.status === "closed" ? { unread_count: 0 } : {}),
  });
  done();
}

/* ---------- Conexão pelo WhatsApp Web, com a extensão (owner/admin) ---------- */

/** Gera o código que a pessoa digita na extensão. A conexão atual só cai quando o código é usado. */
export async function createPairCode(_: FormState, _form: FormData): Promise<FormState> {
  const s = await requireOrgSession("whatsapp:manage");
  const code = newPairCode();
  const { error } = await createAdminClient()
    .from("whatsapp_web_connections")
    .upsert({
      organization_id: s.org.id,
      pair_code_hash: hashSecret(code),
      pair_expires_at: new Date(Date.now() + PAIR_MINUTES * 60_000).toISOString(),
    });
  if (error) return { error: "Não foi possível gerar o código. Tente de novo." };
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "whatsapp_web.code_created",
    entity: "whatsapp_web_connection",
  });
  return { ok: `Código: ${showPairCode(code)} (vale por ${PAIR_MINUTES} minutos e uma única vez)` };
}

export async function disconnectWhatsAppWeb() {
  const s = await requireOrgSession("whatsapp:manage");
  const admin = createAdminClient();
  const { data } = await admin
    .from("whatsapp_web_connections")
    .delete()
    .eq("organization_id", s.org.id)
    .select("organization_id");
  if (data?.length) {
    // O que ainda não saiu não pode ir embora numa conexão futura.
    await admin
      .from("messages")
      .update({ status: "failed", error: "Não enviada: o WhatsApp Web foi desconectado." })
      .eq("organization_id", s.org.id)
      .eq("channel", "web")
      .eq("status", "queued")
      .is("claimed_at", null);
    await audit({
      organizationId: s.org.id,
      actorId: s.userId,
      action: "whatsapp_web.disconnected",
      entity: "whatsapp_web_connection",
    });
  }
  revalidatePath("/configuracoes");
}

/* ---------- Conexão pela API oficial da Meta (owner/admin) ---------- */

export async function saveWhatsAppAccount(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("whatsapp:manage");
  const digits = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.replace(/\s/g, "") : "");
  const parsed = z
    .object({
      phoneNumberId: z.string().regex(/^\d{5,30}$/, "Phone number ID inválido (só números, do painel da Meta)."),
      wabaId: z
        .string()
        .regex(/^(\d{5,30})?$/, "WhatsApp Business Account ID inválido.")
        .transform((v) => v || null),
      displayPhone: z.string().transform((v, ctx) => {
        const p = normalizePhone(v);
        if (!p) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Número da clínica inválido. Use DDD + número." });
        return p ?? z.NEVER;
      }),
      token: z.string().trim().max(1000),
    })
    .safeParse({
      phoneNumberId: digits(form.get("phoneNumberId")),
      wabaId: digits(form.get("wabaId")),
      displayPhone: typeof form.get("displayPhone") === "string" ? form.get("displayPhone") : "",
      token: typeof form.get("token") === "string" ? form.get("token") : "",
    });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { phoneNumberId, wabaId, displayPhone, token } = parsed.data;

  const admin = createAdminClient();
  const { data: current } = await admin
    .from("whatsapp_accounts")
    .select("id,access_token")
    .eq("organization_id", s.org.id)
    .maybeSingle();
  const finalToken = token || current?.access_token;
  if (!finalToken) return { error: "Cole o token de acesso permanente da Meta." };

  const check = await checkConnection(phoneNumberId, finalToken);
  if (!check.ok)
    return { error: "A Meta não confirmou esse número com esse token. Confira o Phone number ID e o token." };

  const row = {
    organization_id: s.org.id,
    phone_number_id: phoneNumberId,
    waba_id: wabaId,
    display_phone: displayPhone,
    access_token: finalToken,
    status: "active",
    updated_at: new Date().toISOString(),
  };
  const { error } = current
    ? await admin.from("whatsapp_accounts").update(row).eq("id", current.id)
    : await admin.from("whatsapp_accounts").insert(row);
  if (error) {
    return {
      error:
        error.code === "23505"
          ? "Esse número já está conectado a outra clínica."
          : "Não foi possível salvar a conexão.",
    };
  }
  // Nunca grave o token no histórico.
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: current ? "whatsapp.updated" : "whatsapp.connected",
    entity: "whatsapp_account",
  });
  revalidatePath("/configuracoes");
  return { ok: `WhatsApp conectado${check.name ? `: ${check.name}` : ""}.` };
}

export async function disconnectWhatsApp() {
  const s = await requireOrgSession("whatsapp:manage");
  const admin = createAdminClient();
  const { data } = await admin.from("whatsapp_accounts").delete().eq("organization_id", s.org.id).select("id");
  if (data?.length)
    await audit({
      organizationId: s.org.id,
      actorId: s.userId,
      action: "whatsapp.disconnected",
      entity: "whatsapp_account",
    });
  revalidatePath("/configuracoes");
}
