import "server-only";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import type { Settings } from "./first-contact";

type Admin = ReturnType<typeof createAdminClient>;
export type AssistantSettings = Settings & {
  enabled: boolean;
  mode: "sugerir" | "automatico";
  audience: "primeiro" | "todos";
  resume_hours: number;
  wait_minutes: number;
  monthly_limit: number;
};

const DEFAULTS: AssistantSettings = {
  enabled: false,
  mode: "sugerir",
  audience: "todos",
  resume_hours: 8,
  assistant_name: "Mia",
  clinic_info: "",
  wait_minutes: 3,
  open_hour: 8,
  close_hour: 18,
  weekend: false,
  monthly_limit: 1000,
};

/** Tabelas só do servidor: confira antes a permissão do usuário. */
export async function assistantSettings(db: Admin, orgId: string): Promise<AssistantSettings> {
  const { data, error } = await db
    .from("ai_settings")
    .select("enabled,mode,audience,resume_hours,assistant_name,clinic_info,wait_minutes,open_hour,close_hour,weekend,monthly_limit")
    .eq("organization_id", orgId)
    .maybeSingle();
  if (error) throw new Error("ai_settings_failed");
  return data ?? DEFAULTS;
}

/** Respostas escritas pela IA e custo estimado no mês, no horário de Brasília. */
export async function monthUsage(db: Admin, orgId: string) {
  const [y, m] = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).split("-");
  let cost = 0;
  let replies = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("ai_usage")
      .select("cost_usd")
      .eq("organization_id", orgId)
      .gte("created_at", `${y}-${m}-01T00:00:00-03:00`)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error("ai_usage_failed");
    for (const r of data) cost += Number(r.cost_usd);
    replies += data.length;
    if (data.length < 1000) return { replies, cost };
  }
}

export type FaqRow = { id: string; question: string; answer: string; active: boolean };
export async function listFaq(db: Admin, orgId: string): Promise<FaqRow[]> {
  const { data, error } = await db
    .from("ai_faq")
    .select("id,question,answer,active")
    .eq("organization_id", orgId)
    .order("created_at");
  if (error) throw new Error("ai_faq_failed");
  return data;
}

export type QuestionRow = { id: string; question: string; times: number };
/** O que perguntaram e a assistente não soube responder, das mais repetidas para as menos. */
export async function openQuestions(db: Admin, orgId: string): Promise<QuestionRow[]> {
  const { data, error } = await db
    .from("ai_questions")
    .select("id,question,times")
    .eq("organization_id", orgId)
    .eq("status", "aberta")
    .order("times", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(20);
  if (error) throw new Error("ai_questions_failed");
  return data;
}

export const REPORT_DAYS = 30;
export type Report = {
  sessions: number;
  done: number;
  alone: number;
  reasons: Record<string, number>;
  suggestions: Partial<Record<"pendente" | "enviada" | "editada" | "descartada" | "vencida", number>>;
};
export async function assistantReport(db: Admin, orgId: string): Promise<Report> {
  const { data, error } = await db.rpc("ai_report", { p_org: orgId, p_days: REPORT_DAYS });
  if (error) throw new Error("ai_report_failed");
  return data as Report;
}
