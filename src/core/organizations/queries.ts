import "server-only";
import { createClient } from "@/infrastructure/supabase/server";

/** Entradas do admin master na clínica, para ela conferir. O RLS só mostra a responsáveis e administradores. */
export async function platformEntries(orgId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id,created_at,meta")
    .eq("organization_id", orgId)
    .eq("action", "organization.entered")
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error("platform_entries_failed");
  return data.map((e) => ({
    id: e.id as number,
    created_at: e.created_at as string,
    reason: (e.meta as { reason?: string } | null)?.reason ?? null,
  }));
}
