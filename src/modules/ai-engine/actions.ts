"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/core/audit";
import type { FormState } from "@/core/auth/actions";
import { requireOrgSession } from "@/core/auth/session";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { createClient } from "@/infrastructure/supabase/server";
import { settingsForm } from "./first-contact";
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
  if (v.enabled && !aiReady()) return { error: "Falta a chave da Anthropic na Vercel (ANTHROPIC_API_KEY). Veja o passo abaixo." };
  const db = createAdminClient();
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
    meta: { enabled: v.enabled },
  });
  revalidatePath("/configuracoes");
  return { ok: v.enabled ? "Salvo. A assistente está ligada." : "Salvo. A assistente está desligada." };
}

/** Desliga a assistente nesta conversa. */
export async function stopAssistant(form: FormData) {
  const s = await requireOrgSession("inbox:reply");
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return;
  // Leitura com a sessão do usuário: o RLS garante que a conversa é da clínica dele.
  const supabase = await createClient();
  const { data: conv } = await supabase
    .from("conversations")
    .select("id")
    .eq("organization_id", s.org.id)
    .eq("id", id.data)
    .maybeSingle();
  if (!conv) return;
  await createAdminClient().from("ai_conversations").upsert({
    conversation_id: conv.id,
    organization_id: s.org.id,
    state: "parada",
    reason: "equipe",
    updated_at: new Date().toISOString(),
  });
  revalidatePath("/atendimento");
}
