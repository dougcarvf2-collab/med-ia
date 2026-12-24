import "server-only";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { AGENT, type Settings } from "./first-contact";

type Admin = ReturnType<typeof createAdminClient>;
export type AssistantSettings = Settings & { enabled: boolean; wait_minutes: number; monthly_limit: number };

const DEFAULTS: AssistantSettings = {
  enabled: false,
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
    .select("enabled,assistant_name,clinic_info,wait_minutes,open_hour,close_hour,weekend,monthly_limit")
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
      .eq("agent", AGENT)
      .gte("created_at", `${y}-${m}-01T00:00:00-03:00`)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error("ai_usage_failed");
    for (const r of data) cost += Number(r.cost_usd);
    replies += data.length;
    if (data.length < 1000) return { replies, cost };
  }
}
