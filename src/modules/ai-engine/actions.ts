"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/core/audit";
import type { FormState } from "@/core/auth/actions";
import { requireOrgSession } from "@/core/auth/session";
import { PLANS } from "@/core/permissions";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { createClient } from "@/infrastructure/supabase/server";
import { faqForm, hasInfo, settingsForm } from "./first-contact";
import { aiReady } from "./runner";

export async function saveAssistant(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("ai:manage");
  const parsed = settingsForm.safeParse({
    ...Object.fromEntries(form),
    enabled: form.get("enabled") === "on",
    weekend: form.get("weekend") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  if (v.enabled && !PLANS[s.org.plan].ai) return { error: "A assistente faz parte dos planos Premium e Alpha." };
  if (v.enabled && !aiReady()) return { error: "Falta a chave da Anthropic na Vercel (ANTHROPIC_API_KEY). Veja o passo abaixo." };
  const db = createAdminClient();
  if (v.enabled && !hasInfo(v.clinic_info)) {
    const { count } = await db
      .from("ai_faq")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", s.org.id)
      .eq("active", true);
    if (!count) return { error: "Preencha as informações da clínica ou cadastre uma pergunta antes de ligar a assistente." };
  }
  const { data: before } = await db.from("ai_settings").select("enabled").eq("organization_id", s.org.id).maybeSingle();
  const now = new Date().toISOString();
  const { error } = await db.from("ai_settings").upsert({
    organization_id: s.org.id,
    ...v,
    updated_at: now,
    // Só responde quem escrever depois de ligar.
    ...(v.enabled && !before?.enabled ? { enabled_at: now } : {}),
  });
  if (error) return { error: "Não foi possível salvar. Tente de novo." };
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "ai_assistant.saved",
    entity: "ai_settings",
    meta: { enabled: v.enabled, mode: v.mode, audience: v.audience },
  });
  revalidatePath("/assistente");
  return { ok: v.enabled ? `Salvo. A assistente está ligada e ${v.mode === "sugerir" ? "só sugere respostas" : "responde sozinha"}.` : "Salvo. A assistente está desligada." };
}

/* ---------- Perguntas e respostas ---------- */

const uuid = z.string().uuid();

/** Cadastra ou, com `id`, muda uma pergunta. Com `from`, resolve uma pergunta que ficou sem resposta. */
export async function saveFaq(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("ai:manage");
  const parsed = faqForm.safeParse({ question: form.get("question"), answer: form.get("answer") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const db = createAdminClient();
  const now = new Date().toISOString();
  const id = uuid.safeParse(form.get("id")).data;
  if (id) {
    const { data, error } = await db
      .from("ai_faq")
      .update({ ...parsed.data, active: form.get("active") === "on", updated_at: now })
      .eq("organization_id", s.org.id)
      .eq("id", id)
      .select("id");
    if (error || !data.length) return { error: "Não foi possível salvar. Atualize a página e tente de novo." };
  } else {
    const { error } = await db.from("ai_faq").insert({ ...parsed.data, organization_id: s.org.id });
    if (error)
      return {
        error: error.message.includes("faq_limit")
          ? "A clínica já tem 60 perguntas. Apague ou junte algumas."
          : "Não foi possível salvar. Tente de novo.",
      };
    const from = uuid.safeParse(form.get("from")).data;
    if (from) await closeQuestion(db, s.org.id, from, "respondida");
  }
  revalidatePath("/assistente");
  return { ok: "Salvo. A assistente já pode usar." };
}

export async function deleteFaq(form: FormData) {
  const s = await requireOrgSession("ai:manage");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  await createAdminClient().from("ai_faq").delete().eq("organization_id", s.org.id).eq("id", id.data);
  revalidatePath("/assistente");
}

function closeQuestion(db: ReturnType<typeof createAdminClient>, org: string, id: string, status: "respondida" | "dispensada") {
  return db
    .from("ai_questions")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("organization_id", org)
    .eq("id", id)
    .eq("status", "aberta");
}

export async function dismissQuestion(form: FormData) {
  const s = await requireOrgSession("ai:manage");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  await closeQuestion(createAdminClient(), s.org.id, id.data, "dispensada");
  revalidatePath("/assistente");
}

/* ---------- Na conversa ---------- */

/** Leitura com a sessão do usuário: o RLS diz se a sugestão é da clínica e de uma conversa que ele alcança. */
async function canReachSuggestion(id: string) {
  const { data } = await (await createClient()).from("ai_suggestions").select("id").eq("id", id).maybeSingle();
  return Boolean(data);
}

/** Envia a sugestão, com ou sem mudança. O banco garante que ela sai uma vez só. */
export async function sendSuggestion(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("inbox:reply");
  const parsed = z
    .object({ id: uuid, body: z.string().trim().min(1, "Escreva a mensagem.").max(4096, "Mensagem longa demais.") })
    .safeParse({ id: form.get("id"), body: form.get("body") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!(await canReachSuggestion(parsed.data.id))) return { error: "Sugestão não encontrada." };
  const { data, error } = await createAdminClient().rpc("decide_ai_suggestion", {
    p_org: s.org.id,
    p_id: parsed.data.id,
    p_user: s.userId,
    p_body: parsed.data.body,
  });
  if (error) return { error: "Não foi possível enviar. Tente de novo." };
  if (!data) return { error: "Esta sugestão já não vale: a conversa mudou. Atualize a página." };
  revalidatePath("/atendimento");
  return { ok: undefined };
}

export async function discardSuggestion(form: FormData) {
  const s = await requireOrgSession("inbox:reply");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success || !(await canReachSuggestion(id.data))) return;
  await createAdminClient().rpc("decide_ai_suggestion", { p_org: s.org.id, p_id: id.data, p_user: s.userId, p_body: null });
  revalidatePath("/atendimento");
}

/** Desliga a assistente para esta pessoa ou, com `on`, liga de novo. */
export async function toggleAssistant(form: FormData) {
  const s = await requireOrgSession("inbox:reply");
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return;
  // Leitura com a sessão do usuário: o RLS garante que a conversa é da clínica dele.
  const supabase = await createClient();
  const { data: conv } = await supabase
    .from("conversations")
    .select("id,contact_id")
    .eq("organization_id", s.org.id)
    .eq("id", id.data)
    .maybeSingle();
  if (!conv) return;
  const db = createAdminClient();
  const updated_at = new Date().toISOString();
  if (form.get("on")) {
    // "Parar" vale para a pessoa: pode ter sido em outra conversa dela.
    const { data: all } = await supabase.from("conversations").select("id").eq("contact_id", conv.contact_id);
    await db
      .from("ai_conversations")
      .update({ state: "ativa", reason: null, replies: 0, tries: 0, claimed_at: null, session_id: null, updated_at })
      .eq("organization_id", s.org.id)
      .eq("reason", "equipe")
      .in("conversation_id", (all ?? []).map((c) => c.id));
  } else {
    const { error } = await db
      .from("ai_conversations")
      .upsert({ conversation_id: conv.id, organization_id: s.org.id, state: "parada", reason: "equipe", updated_at });
    if (error) return;
    await db
      .from("ai_suggestions")
      .update({ status: "descartada", decided_by: s.userId, decided_at: updated_at })
      .eq("conversation_id", conv.id)
      .eq("status", "pendente");
  }
  revalidatePath("/atendimento");
}
