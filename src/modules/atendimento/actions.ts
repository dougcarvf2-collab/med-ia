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
import { PAIR_MINUTES, QR_MINUTES, hashSecret, newPairCode, showPairCode } from "@/modules/whatsapp/web";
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
      ...(conv.assignee_id || s.visiting ? {} : { assignee_id: s.userId }),
    })
    .eq("id", conv.id);

  done();
  return failure ? { error: `A Meta recusou o envio: ${failure}` } : { ok: undefined };
}

/** Data e hora do formulário, no horário de Brasília. */
const scheduleInput = z
  .object({
    body: z.string().trim().min(1, "Escreva a mensagem.").max(4096, "Mensagem longa demais."),
    at: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, "Escolha o dia e a hora do envio.")
      .transform((v) => new Date(`${v.slice(0, 16)}:00-03:00`)),
  })
  .refine((v) => !Number.isNaN(v.at.getTime()), "Data ou hora inválida.")
  .refine((v) => v.at.getTime() > Date.now(), "Esse horário já passou. Escolha outro.")
  .refine((v) => v.at.getTime() < Date.now() + 366 * 86_400_000, "Agende para no máximo um ano à frente.");

/** Agenda uma mensagem na conversa ou, com `scheduled`, muda uma que ainda não saiu. O conector envia na hora marcada. */
export async function scheduleMessage(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("inbox:reply");
  const parsed = scheduleInput.safeParse({ body: form.get("body"), at: form.get("at") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return { error: "Conversa não encontrada." };
  const row = { body: parsed.data.body, send_at: parsed.data.at.toISOString() };
  const admin = createAdminClient();

  if (form.get("scheduled")) {
    const which = uuid.safeParse(form.get("scheduled"));
    if (!which.success || !(await canReachScheduled(which.data))) return { error: "Mensagem agendada não encontrada." };
    const { data, error } = await admin
      .from("scheduled_messages")
      .update({ ...row, status: "agendada" })
      .eq("organization_id", s.org.id)
      .eq("id", which.data)
      .in("status", ["agendada", "falhou"])
      .select("id");
    if (error || !data.length) return { error: "Essa mensagem já saiu ou foi cancelada." };
  } else {
    // Leitura com a sessão do usuário: o RLS garante que a conversa é da clínica dele.
    const supabase = await createClient();
    const { data: conv } = await supabase
      .from("conversations")
      .select("id,status")
      .eq("organization_id", s.org.id)
      .eq("id", id.data)
      .maybeSingle();
    if (!conv) return { error: "Conversa não encontrada." };
    if (conv.status !== "open") return { error: "Reabra a conversa para agendar." };
    if ((await whatsappChannel(admin, s.org.id)).channel !== "web")
      return { error: "O agendamento funciona com o WhatsApp conectado por QR code ou pela extensão." };
    const { error } = await admin
      .from("scheduled_messages")
      .insert({ ...row, organization_id: s.org.id, conversation_id: conv.id, created_by: s.userId });
    if (error) return { error: "Não foi possível agendar. Tente de novo." };
  }
  done();
  return { ok: undefined };
}

export async function cancelScheduled(form: FormData) {
  const s = await requireOrgSession("inbox:reply");
  const id = uuid.safeParse(form.get("scheduled"));
  if (!id.success || !(await canReachScheduled(id.data))) return;
  await createAdminClient()
    .from("scheduled_messages")
    .update({ status: "cancelada" })
    .eq("organization_id", s.org.id)
    .eq("id", id.data)
    .in("status", ["agendada", "falhou"]);
  done();
}

/** Leitura com a sessão do usuário: o RLS diz se a mensagem agendada é da clínica e de uma conversa que ele alcança. */
async function canReachScheduled(id: string) {
  const { data } = await (await createClient()).from("scheduled_messages").select("id").eq("id", id).maybeSingle();
  return Boolean(data);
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
  const s = await requireOrgSession("inbox:assign");
  const id = uuid.safeParse(form.get("id"));
  const raw = form.get("assignee");
  const to = raw === "" || raw === "none" ? null : uuid.safeParse(raw).data;
  if (!id.success || to === undefined) return;
  await updateConversation(s.org.id, id.data, { assignee_id: to });
  done();
}

export async function takeConversation(form: FormData) {
  const s = await requireOrgSession("inbox:assign");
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

/** Apaga a conversa e as mensagens no MED.IA. O contato fica, e nada muda no celular da clínica. */
export async function deleteConversation(id: string): Promise<{ error?: string }> {
  const s = await requireOrgSession("inbox:delete");
  const conv = uuid.safeParse(id);
  if (!conv.success) return { error: "Conversa não encontrada." };
  // O filtro pela clínica e o registro de quem apagou ficam na função.
  const { data, error } = await createAdminClient().rpc("delete_conversation", {
    p_org: s.org.id,
    p_conv: conv.data,
    p_actor: s.userId,
  });
  if (error) return { error: "Não foi possível apagar. Tente de novo." };
  if (data === "enviando") return { error: "Uma mensagem desta conversa está sendo enviada. Tente de novo em instantes." };
  // Já apagada por outra pessoa: o resultado é o mesmo.
  done();
  return {};
}

/* ---------- Conexão pelo WhatsApp Web, no servidor (owner/admin) ---------- */

/** Situações em que a sessão acabou e só uma nova leitura resolve. */
const ENDED = ["encerrado", "bloqueado", "numero_em_uso"];
/** Tempo para o conector tirar o aparelho do WhatsApp antes de começar outra conexão. */
const stopping = (at: string | null | undefined) => !!at && Date.now() - Date.parse(at) < 60_000;
const STOPPING = "A conexão anterior ainda está sendo encerrada. Tente de novo em um minuto.";

/** Pede o QR code ao conector (connector/). Ele aparece em Configurações em alguns segundos. */
export async function connectWhatsAppServer(_: FormState, _form: FormData): Promise<FormState> {
  const s = await requireOrgSession("whatsapp:manage");
  const admin = createAdminClient();
  const { data: conn, error: readError } = await admin
    .from("whatsapp_web_connections")
    .select("mode,state,paired_at,stop_requested_at")
    .eq("organization_id", s.org.id)
    .maybeSingle();
  if (readError) return { error: "Não foi possível pedir o QR code. Tente de novo." };
  if (stopping(conn?.stop_requested_at)) return { error: STOPPING };

  const server = conn?.mode === "servidor";
  const ended = !!conn && ENDED.includes(conn.state);
  if (server && conn.paired_at && !ended) return { error: "O WhatsApp já está conectado. Desconecte para trocar." };

  const now = Date.now();
  const qr_until = new Date(now + QR_MINUTES * 60_000).toISOString();
  // Pedido em andamento só ganha mais tempo; nos outros casos a sessão começa do zero.
  const fresh = !server || ended || !!conn?.stop_requested_at;
  if (fresh) {
    const { error } = await admin.from("whatsapp_session_data").delete().eq("organization_id", s.org.id);
    if (error) return { error: "Não foi possível pedir o QR code. Tente de novo." };
  }
  const { error } = await admin.from("whatsapp_web_connections").upsert({
    organization_id: s.org.id,
    mode: "servidor",
    qr_until,
    updated_at: new Date(now).toISOString(),
    ...(fresh
      ? {
          // Sem o token antigo, a extensão se desliga sozinha: um só caminho por vez.
          token_hash: null,
          pair_code_hash: null,
          pair_expires_at: null,
          paired_at: null,
          phone: null,
          state: "aguardando",
          last_seen_at: null,
          synced_at: null,
          qr: null,
          stop_requested_at: null,
        }
      : {}),
  });
  if (error) return { error: "Não foi possível pedir o QR code. Tente de novo." };
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "whatsapp_server.qr_requested",
    entity: "whatsapp_web_connection",
  });
  revalidatePath("/configuracoes");
  return { ok: undefined };
}

/* ---------- Conexão pelo WhatsApp Web, com a extensão (owner/admin) ---------- */

/** Gera o código que a pessoa digita na extensão. A conexão atual só cai quando o código é usado. */
export async function createPairCode(_: FormState, _form: FormData): Promise<FormState> {
  const s = await requireOrgSession("whatsapp:manage");
  const admin = createAdminClient();
  const { data: conn } = await admin
    .from("whatsapp_web_connections")
    .select("mode,state,paired_at,stop_requested_at")
    .eq("organization_id", s.org.id)
    .maybeSingle();
  const server = conn?.mode === "servidor";
  if (server) {
    if (conn.paired_at && !ENDED.includes(conn.state))
      return { error: "Desconecte o número conectado pelo QR code antes de usar a extensão." };
    if (stopping(conn.stop_requested_at)) return { error: STOPPING };
    await admin.from("whatsapp_session_data").delete().eq("organization_id", s.org.id);
  }
  const code = newPairCode();
  const { error } = await admin
    .from("whatsapp_web_connections")
    .upsert({
      organization_id: s.org.id,
      pair_code_hash: hashSecret(code),
      pair_expires_at: new Date(Date.now() + PAIR_MINUTES * 60_000).toISOString(),
      ...(server
        ? { mode: "extensao", state: "aguardando", paired_at: null, qr: null, qr_until: null, stop_requested_at: null }
        : {}),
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
  // Pelo servidor, quem encerra é o conector: ele tira o aparelho do WhatsApp e apaga a conexão com a sessão.
  const { data: stopped } = await admin
    .from("whatsapp_web_connections")
    .update({
      stop_requested_at: new Date().toISOString(),
      paired_at: null,
      phone: null,
      state: "desconectado",
      qr: null,
      qr_until: null,
    })
    .eq("organization_id", s.org.id)
    .eq("mode", "servidor")
    .select("organization_id");
  const { data: removed } = await admin
    .from("whatsapp_web_connections")
    .delete()
    .eq("organization_id", s.org.id)
    .eq("mode", "extensao")
    .select("organization_id");
  if (stopped?.length || removed?.length) {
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
