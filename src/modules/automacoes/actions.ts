"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/core/audit";
import type { FormState } from "@/core/auth/actions";
import { requireOrgSession } from "@/core/auth/session";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { getRule } from "./queries";
import { readRuleForm, reminderForm } from "./schema";

type Admin = ReturnType<typeof createAdminClient>;
const uuid = z.string().uuid();

/** Sem esta linha nada roda. Começa da última mensagem: o que já foi escrito não dispara nada. */
async function startAutomations(db: Admin, orgId: string) {
  const { data } = await db
    .from("messages")
    .select("id")
    .eq("organization_id", orgId)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await db
    .from("automation_settings")
    .upsert({ organization_id: orgId, last_message_id: data?.id ?? 0 }, { onConflict: "organization_id", ignoreDuplicates: true });
  return !error;
}

export async function saveRule(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("automations:manage");
  const parsed = readRuleForm(form);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const db = createAdminClient();
  if (!(await startAutomations(db, s.org.id))) return { error: "Não foi possível salvar. Tente de novo." };
  const id = uuid.safeParse(form.get("id")).data;
  const row = { ...v, updated_at: new Date().toISOString() };
  const { data, error } = id
    ? await db.from("automation_rules").update(row).eq("organization_id", s.org.id).eq("id", id).select("id").maybeSingle()
    : await db.from("automation_rules").insert({ ...row, organization_id: s.org.id }).select("id").single();
  if (error || !data) {
    return {
      error: error?.message.includes("rule_limit")
        ? "A clínica já tem 20 automações. Apague alguma antes de criar outra."
        : error?.message.includes("cross_org_reference") || error?.code === "23503"
          ? "A etiqueta ou a pessoa escolhida não existe mais. Atualize a página."
          : "Não foi possível salvar. Atualize a página e tente de novo.",
    };
  }
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "automation.saved",
    entity: "automation_rule",
    entityId: data.id,
    meta: { kind: v.kind, active: v.active },
  });
  revalidatePath("/automacoes");
  redirect("/automacoes");
}

export async function toggleRule(form: FormData) {
  const s = await requireOrgSession("automations:manage");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  const db = createAdminClient();
  const rule = await getRule(db, s.org.id, id.data);
  if (!rule) return;
  const active = form.get("on") === "1";
  // Etiqueta apagada: é preciso escolher outra antes de ligar.
  if (active && rule.kind === "etiqueta" && !rule.tag_id && !rule.label_id) redirect(`/automacoes/${rule.id}`);
  if (active && !(await startAutomations(db, s.org.id))) return;
  const { error } = await db
    .from("automation_rules")
    .update({ active, updated_at: new Date().toISOString() })
    .eq("organization_id", s.org.id)
    .eq("id", rule.id);
  if (error) throw new Error("automation_toggle_failed");
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: active ? "automation.on" : "automation.off",
    entity: "automation_rule",
    entityId: rule.id,
  });
  revalidatePath("/automacoes");
}

export async function deleteRule(form: FormData) {
  const s = await requireOrgSession("automations:manage");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  const { error } = await createAdminClient().from("automation_rules").delete().eq("organization_id", s.org.id).eq("id", id.data);
  if (error) throw new Error("automation_delete_failed");
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "automation.deleted",
    entity: "automation_rule",
    entityId: id.data,
  });
  revalidatePath("/automacoes");
  redirect("/automacoes");
}

export async function saveReminder(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("automations:manage");
  const parsed = reminderForm.safeParse({ ...Object.fromEntries(form), reminder_enabled: form.get("reminder_enabled") === "on" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const db = createAdminClient();
  const ready = await startAutomations(db, s.org.id);
  const { error } = await db
    .from("automation_settings")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("organization_id", s.org.id);
  if (!ready || error) return { error: "Não foi possível salvar. Tente de novo." };
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "automation.reminder_saved",
    entity: "automation_settings",
    meta: { enabled: parsed.data.reminder_enabled },
  });
  revalidatePath("/automacoes");
  return { ok: parsed.data.reminder_enabled ? "Salvo. O lembrete está ligado." : "Salvo. O lembrete está desligado." };
}
