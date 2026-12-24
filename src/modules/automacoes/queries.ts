import "server-only";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import type { Rule } from "./schema";

/* As tabelas são só do servidor: confira antes a permissão "automations:manage". */
type Admin = ReturnType<typeof createAdminClient>;

const COLS =
  "id,name,active,kind,keywords,new_only,tag_id,label_id,wait_hours,only_status,on_status,on_appointment,message,add_tag_id,set_status,assign_to";

export type Reminder = { reminder_enabled: boolean; reminder_hour: number; reminder_text: string };
/** Igual ao padrão do banco (migração 0014). */
const REMINDER: Reminder = {
  reminder_enabled: false,
  reminder_hour: 10,
  reminder_text: "Olá, {nome}! Aqui é da {clinica}. Lembrete do seu horário: {dia}, às {hora}.",
};

export async function reminderSettings(db: Admin, orgId: string): Promise<Reminder> {
  const { data, error } = await db
    .from("automation_settings")
    .select("reminder_enabled,reminder_hour,reminder_text")
    .eq("organization_id", orgId)
    .maybeSingle();
  if (error) throw new Error("automation_settings_failed");
  return data ?? REMINDER;
}

const monthAgo = () => new Date(Date.now() - 30 * 86_400_000).toISOString();

/** Regras da clínica, com quantas vezes cada uma agiu em 30 dias. */
export async function listRules(db: Admin, orgId: string): Promise<(Rule & { runs: number })[]> {
  const { data, error } = await db
    .from("automation_rules")
    .select(`${COLS},automation_runs(count)`)
    .eq("organization_id", orgId)
    .gte("automation_runs.created_at", monthAgo())
    .order("created_at");
  if (error) throw new Error("automation_rules_failed");
  return (data as unknown as (Rule & { automation_runs: { count: number }[] })[]).map(({ automation_runs, ...r }) => ({
    ...r,
    runs: automation_runs[0]?.count ?? 0,
  }));
}

export async function getRule(db: Admin, orgId: string, id: string): Promise<Rule | null> {
  const { data } = await db.from("automation_rules").select(COLS).eq("organization_id", orgId).eq("id", id).maybeSingle();
  return data as Rule | null;
}

/** Números de 30 dias e as últimas ações. */
export async function automationReport(db: Admin, orgId: string) {
  const since = monthAgo();
  const head = { count: "exact" as const, head: true };
  const reminders = () => db.from("appointment_reminders").select("appointment_id", head).eq("organization_id", orgId).gte("sent_at", since);
  const [messages, sent, confirmed, recent] = await Promise.all([
    db.from("automation_runs").select("id", head).eq("organization_id", orgId).not("message_id", "is", null).gte("created_at", since),
    reminders(),
    reminders().eq("answer", "confirmou"),
    db
      .from("automation_runs")
      .select("id,created_at,contacts(id,name),automation_rules(name),messages(status)")
      .eq("organization_id", orgId)
      .order("id", { ascending: false })
      .limit(10),
  ]);
  return {
    messages: (messages.count ?? 0) + (sent.count ?? 0),
    reminders: sent.count ?? 0,
    confirmed: confirmed.count ?? 0,
    recent: (recent.data ?? []) as unknown as {
      id: number;
      created_at: string;
      contacts: { id: string; name: string };
      automation_rules: { name: string };
      messages: { status: string } | null;
    }[],
  };
}
