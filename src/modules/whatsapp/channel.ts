import "server-only";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import type { WebConnection } from "./web";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Por onde a clínica fala: WhatsApp Web (servidor ou extensão), se conectado; senão a API oficial; senão nada.
 * Chame só depois de conferir que o usuário é da clínica.
 */
export async function whatsappChannel(db: Admin, orgId: string) {
  const [{ data: web }, { data: cloud }] = await Promise.all([
    db
      .from("whatsapp_web_connections")
      .select("mode,paired_at,phone,state,last_seen_at,qr,qr_until")
      .eq("organization_id", orgId)
      .maybeSingle(),
    db.from("whatsapp_accounts").select("id").eq("organization_id", orgId).eq("status", "active").maybeSingle(),
  ]);
  const conn = web as WebConnection | null;
  if (conn?.paired_at) return { channel: "web" as const, web: conn };
  return { channel: cloud ? ("cloud" as const) : null, web: conn };
}
