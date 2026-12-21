import "server-only";
import { createAdminClient } from "@/infrastructure/supabase/admin";

/** Registro de ações administrativas. Nunca grave senha, token ou conteúdo de mensagem aqui. */
export async function audit(entry: {
  organizationId: string | null;
  actorId: string;
  action: string;
  entity?: string;
  entityId?: string;
  meta?: Record<string, string | number | boolean | null>;
}) {
  const { error } = await createAdminClient().from("audit_logs").insert({
    organization_id: entry.organizationId,
    actor_id: entry.actorId,
    action: entry.action,
    entity: entry.entity ?? null,
    entity_id: entry.entityId ?? null,
    meta: entry.meta ?? {},
  });
  if (error) console.error("audit_log_failed", error.code);
}
