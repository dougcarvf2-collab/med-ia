import "server-only";
import { createClient } from "@/infrastructure/supabase/server";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { audienceSize } from "./runner";
import { audienceOf, type CampaignStatus } from "./schema";

export type CampaignRow = {
  id: string;
  name: string;
  channel: "cloud" | "web";
  template_name: string | null;
  status: CampaignStatus;
  scheduled_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  total: number;
  sent: number;
  failed: number;
  skipped: number;
  created_at: string;
};

const COLS =
  "id,name,channel,template_name,status,scheduled_at,started_at,finished_at,total,sent,failed,skipped,created_at";

export async function listCampaigns(orgId: string): Promise<CampaignRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("campaigns")
    .select(COLS)
    .eq("organization_id", orgId)
    .order("created_at", { ascending: false })
    .limit(100);
  return (data ?? []) as CampaignRow[];
}

export const RECIPIENTS_PAGE = 50;

export async function getCampaign(orgId: string, id: string, page = 1) {
  const supabase = await createClient();
  const { data: c } = await supabase
    .from("campaigns")
    .select(`${COLS},template_lang,body_preview,uses_name,audience,day_only`)
    .eq("organization_id", orgId)
    .eq("id", id)
    .maybeSingle();
  if (!c) return null;

  const [{ data: rec, count }, { data: delivery }] = await Promise.all([
    supabase
      .from("campaign_recipients")
      .select("id,status,error,processed_at,contacts(id,name,phone),messages(status)", { count: "exact" })
      .eq("campaign_id", id)
      .order("id")
      .range((page - 1) * RECIPIENTS_PAGE, page * RECIPIENTS_PAGE - 1),
    // Entregue/lida vêm dos avisos da Meta gravados na mensagem.
    supabase
      .from("campaign_recipients")
      .select("messages(status)")
      .eq("campaign_id", id)
      .eq("status", "enviada")
      .limit(5000),
  ]);
  const st = (delivery ?? []).map((d) => (d.messages as unknown as { status: string } | null)?.status);
  const read = st.filter((x) => x === "read").length;
  const delivered = st.filter((x) => x === "delivered").length + read;

  return {
    campaign: c as CampaignRow & { template_lang: string; body_preview: string; uses_name: boolean; audience: unknown; day_only: boolean },
    recipients: (rec ?? []).map((r) => ({
      id: r.id as number,
      status: r.status as string,
      error: r.error as string | null,
      processed_at: r.processed_at as string | null,
      contact: r.contacts as unknown as { id: string; name: string; phone: string } | null,
      delivery: (r.messages as unknown as { status: string } | null)?.status ?? null,
    })),
    recipientsTotal: count ?? 0,
    delivered,
    read,
  };
}

/** Quantos contatos receberiam hoje (para rascunho e agendada). */
export async function estimateAudience(orgId: string, audience: unknown) {
  return audienceSize(createAdminClient(), orgId, audienceOf(audience));
}
