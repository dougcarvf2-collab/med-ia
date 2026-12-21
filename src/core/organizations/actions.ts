"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { createClient } from "@/infrastructure/supabase/server";
import { requireOrgSession, requireSuperAdmin } from "@/core/auth/session";
import { audit } from "@/core/audit";
import { assignableRoles } from "@/core/permissions";
import type { FormState } from "@/core/auth/actions";

const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL!;

/* ---------- Super Admin ---------- */

export async function createOrganization(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireSuperAdmin();
  const parsed = z
    .object({
      name: z.string().trim().min(2, "Informe o nome da clínica.").max(120),
      plan: z.enum(["start", "professional"]),
      ownerEmail: z.string().trim().toLowerCase().email("E-mail do responsável inválido."),
      ownerName: z.string().trim().min(2, "Informe o nome do responsável.").max(120),
    })
    .safeParse({
      name: form.get("name"),
      plan: form.get("plan"),
      ownerEmail: form.get("ownerEmail"),
      ownerName: form.get("ownerName"),
    });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, plan, ownerEmail, ownerName } = parsed.data;

  const admin = createAdminClient();
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(ownerEmail, {
    data: { full_name: ownerName },
    redirectTo: `${siteUrl()}/auth/callback?next=/definir-senha`,
  });
  if (inviteError || !invited.user) {
    return { error: "Não foi possível convidar esse e-mail. Ele já pode ter uma conta." };
  }

  const { data: orgId, error } = await admin.rpc("create_organization", {
    org_name: name,
    org_plan: plan,
    owner: invited.user.id,
  });
  if (error) {
    await admin.auth.admin.deleteUser(invited.user.id); // desfaz o convite se a clínica não nasceu
    return { error: "Não foi possível criar a clínica. Nada foi salvo." };
  }

  await audit({
    organizationId: orgId as string,
    actorId: actor.userId,
    action: "organization.created",
    entity: "organization",
    entityId: orgId as string,
    meta: { plan },
  });
  revalidatePath("/admin");
  return { ok: `Clínica criada. Enviamos o convite para ${ownerEmail}.` };
}

export async function setOrganizationStatus(form: FormData) {
  const actor = await requireSuperAdmin();
  const parsed = z
    .object({ id: z.string().uuid(), status: z.enum(["active", "suspended"]) })
    .safeParse({ id: form.get("id"), status: form.get("status") });
  if (!parsed.success) return;

  const { error } = await createAdminClient()
    .from("organizations")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id);
  if (error) return;

  await audit({
    organizationId: parsed.data.id,
    actorId: actor.userId,
    action: parsed.data.status === "suspended" ? "organization.suspended" : "organization.reactivated",
    entity: "organization",
    entityId: parsed.data.id,
  });
  revalidatePath("/admin");
}

/* ---------- Clínica ---------- */

export async function inviteMember(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("team:manage");
  const parsed = z
    .object({
      email: z.string().trim().toLowerCase().email("E-mail inválido."),
      name: z.string().trim().min(2, "Informe o nome.").max(120),
      role: z.enum(["admin", "attendant"]),
    })
    .safeParse({ email: form.get("email"), name: form.get("name"), role: form.get("role") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!assignableRoles(s.role).includes(parsed.data.role)) {
    return { error: "Você não pode atribuir esse papel." };
  }

  const admin = createAdminClient();
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(parsed.data.email, {
    data: { full_name: parsed.data.name },
    redirectTo: `${siteUrl()}/auth/callback?next=/definir-senha`,
  });
  if (inviteError || !invited.user) {
    return { error: "Não foi possível convidar esse e-mail. Ele pode já pertencer a outra clínica." };
  }

  const { error } = await admin
    .from("memberships")
    .insert({ organization_id: s.org.id, user_id: invited.user.id, role: parsed.data.role });
  if (error) {
    await admin.auth.admin.deleteUser(invited.user.id);
    return {
      error: error.message.includes("seat_limit_reached")
        ? "Limite de usuários do plano atingido. Remova alguém ou mude de plano."
        : "Não foi possível adicionar a pessoa.",
    };
  }

  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "member.invited",
    entity: "membership",
    entityId: invited.user.id,
    meta: { role: parsed.data.role },
  });
  revalidatePath("/equipe");
  return { ok: `Convite enviado para ${parsed.data.email}.` };
}

export async function removeMember(form: FormData) {
  const s = await requireOrgSession("team:manage");
  const userId = z.string().uuid().safeParse(form.get("userId"));
  if (!userId.success || userId.data === s.userId) return;

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("memberships")
    .select("role")
    .eq("organization_id", s.org.id)
    .eq("user_id", userId.data)
    .maybeSingle();
  if (!target) return;
  // Só remove quem está abaixo na hierarquia.
  if (!assignableRoles(s.role).includes(target.role)) return;

  const { error } = await admin
    .from("memberships")
    .delete()
    .eq("organization_id", s.org.id)
    .eq("user_id", userId.data);
  if (error) return;

  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "member.removed",
    entity: "membership",
    entityId: userId.data,
  });
  revalidatePath("/equipe");
}

export async function renameOrganization(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("settings:edit");
  const name = z.string().trim().min(2, "Informe o nome da clínica.").max(120).safeParse(form.get("name"));
  if (!name.success) return { error: name.error.issues[0].message };

  // Cliente do usuário: o próprio RLS também barra quem não é owner/admin.
  const supabase = await createClient();
  const { error } = await supabase.from("organizations").update({ name: name.data }).eq("id", s.org.id);
  if (error) return { error: "Não foi possível salvar." };

  await audit({ organizationId: s.org.id, actorId: s.userId, action: "organization.renamed", entity: "organization", entityId: s.org.id });
  revalidatePath("/", "layout");
  return { ok: "Nome atualizado." };
}
