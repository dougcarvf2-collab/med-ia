"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import type { FormState } from "@/core/auth/actions";
import { requireOrgSession } from "@/core/auth/session";
import { audit } from "@/core/audit";
import { RETENTION_MONTHS, shortDate } from "./schema";

const uuid = z.string().uuid();

/** Marca o contato para exclusão. Só vale depois de 7 dias; até lá dá para cancelar e nada automático é enviado. */
export async function requestContactDeletion(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("crm:delete");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return { error: "Contato inválido." };
  // O filtro pela clínica fica na função: contato de outra clínica volta nulo.
  const { data, error } = await createAdminClient().rpc("request_contact_deletion", { p_org: s.org.id, p_contact: id.data });
  if (error || !data) return { error: "Não foi possível marcar a exclusão. Tente de novo." };
  // Sem nome ou telefone no registro: só o identificador.
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "contact.deletion_requested",
    entity: "contact",
    entityId: id.data,
  });
  revalidatePath(`/contatos/${id.data}`);
  revalidatePath("/configuracoes");
  return { ok: `Exclusão marcada para ${shortDate(data as string)}.` };
}

export async function cancelContactDeletion(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("crm:delete");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return { error: "Contato inválido." };
  const { data, error } = await createAdminClient()
    .from("contacts")
    .update({ delete_after: null })
    .eq("organization_id", s.org.id)
    .eq("id", id.data)
    .select("id");
  if (error) return { error: "Não foi possível cancelar. Tente de novo." };
  if (!data.length) return { error: "Esse contato já foi excluído." };
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "contact.deletion_cancelled",
    entity: "contact",
    entityId: id.data,
  });
  revalidatePath(`/contatos/${id.data}`);
  revalidatePath("/configuracoes");
  return { ok: "Exclusão cancelada." };
}

/** Por quanto tempo as mensagens ficam guardadas. Vazio: sem prazo. A limpeza começa 7 dias depois da mudança. */
export async function saveRetention(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("privacy:manage");
  const raw = form.get("months");
  const months = raw === "" ? null : RETENTION_MONTHS.find((m) => String(m) === raw);
  if (months === undefined) return { error: "Escolha o prazo." };
  const db = createAdminClient();
  const { data: now } = await db.from("organizations").select("message_retention_months").eq("id", s.org.id).single();
  // Salvar de novo o mesmo prazo não recomeça a espera.
  if (now && now.message_retention_months === months) return { ok: "Prazo salvo." };
  const { error } = await db
    .from("organizations")
    .update({ message_retention_months: months, message_retention_set_at: months ? new Date().toISOString() : null })
    .eq("id", s.org.id);
  if (error) return { error: "Não foi possível salvar o prazo. Tente de novo." };
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "privacy.retention_changed",
    entity: "organization",
    entityId: s.org.id,
    meta: { months },
  });
  revalidatePath("/configuracoes");
  return { ok: "Prazo salvo." };
}
