"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { createClient } from "@/infrastructure/supabase/server";
import { getSession, requireOrgSession, requireSuperAdmin } from "@/core/auth/session";
import { audit } from "@/core/audit";
import { PLAN_SEATS, assignableRoles } from "@/core/permissions";
import type { FormState } from "@/core/auth/actions";
import { siteUrl } from "@/core/site-url";
import { CLINIC_COOKIE } from "./clinic";
import { inviteMessage, inviteOrLink, recoveryLink } from "./invite";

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
  const invited = await inviteOrLink(ownerEmail, ownerName, `${await siteUrl()}/auth/callback?next=/definir-senha`);
  if (!invited.ok) return { error: invited.error };

  const { data: orgId, error } = await admin.rpc("create_organization", {
    org_name: name,
    org_plan: plan,
    owner: invited.userId,
  });
  if (error) {
    // desfaz o convite se a clínica não nasceu (nunca apaga conta que já existia)
    if (invited.mode !== "existing") await admin.auth.admin.deleteUser(invited.userId);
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
  return { ok: inviteMessage(invited, ownerEmail, "Clínica criada."), link: invited.link };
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

/* ---------- Escolha da clínica (Super Admin ou quem está em mais de uma equipe) ---------- */

export async function openClinic(form: FormData) {
  const s = await getSession();
  if (!s) redirect("/login");
  const clinic = s.clinics.find((c) => c.id === form.get("id"));
  if (!clinic) return;
  (await cookies()).set(CLINIC_COOKIE, clinic.id, {
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 365 * 86_400,
    httpOnly: false, // lido pela tela para perceber a troca feita em outra aba (ClinicGuard)
  });
  if (s.isSuperAdmin) {
    // Super Admin vendo dados de uma clínica: fica no histórico dela.
    await audit({
      organizationId: clinic.id,
      actorId: s.userId,
      action: "organization.entered",
      entity: "organization",
      entityId: clinic.id,
    });
  }
  revalidatePath("/", "layout");
  redirect(form.get("to") === "whatsapp" ? "/configuracoes#whatsapp" : "/painel");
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

  // Confere a vaga antes de criar o convite, para não deixar conta órfã.
  const admin = createAdminClient();
  const { count } = await admin
    .from("memberships")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", s.org.id);
  if ((count ?? 0) >= PLAN_SEATS[s.org.plan])
    return { error: "Limite de usuários do plano atingido. Remova alguém ou mude de plano." };

  const invited = await inviteOrLink(
    parsed.data.email,
    parsed.data.name,
    `${await siteUrl()}/auth/callback?next=/definir-senha`,
  );
  if (!invited.ok) return { error: invited.error };

  const { error } = await admin
    .from("memberships")
    .insert({ organization_id: s.org.id, user_id: invited.userId, role: parsed.data.role });
  if (error) {
    if (invited.mode !== "existing") await admin.auth.admin.deleteUser(invited.userId);
    return {
      error:
        error.code === "23505"
          ? "Essa pessoa já faz parte da equipe."
          : error.message.includes("seat_limit_reached")
            ? "Limite de usuários do plano atingido. Remova alguém ou mude de plano."
            : "Não foi possível adicionar a pessoa.",
    };
  }

  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "member.invited",
    entity: "membership",
    entityId: invited.userId,
    meta: { role: parsed.data.role, via: invited.mode },
  });
  revalidatePath("/equipe");
  return { ok: inviteMessage(invited, parsed.data.email, "Pessoa adicionada à equipe."), link: invited.link };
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

  const { error } = await admin.from("memberships").delete().eq("organization_id", s.org.id).eq("user_id", userId.data);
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

/** Gera um link para a pessoa criar uma nova senha (quando o e-mail não chega). Não envia nada. */
export async function memberAccessLink(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("team:manage");
  const userId = z.string().uuid().safeParse(form.get("userId"));
  if (!userId.success || userId.data === s.userId) return { error: "Pessoa inválida." };

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("memberships")
    .select("role")
    .eq("organization_id", s.org.id)
    .eq("user_id", userId.data)
    .maybeSingle();
  // Só para quem está abaixo na hierarquia e na mesma clínica.
  if (!target || !assignableRoles(s.role).includes(target.role)) return { error: "Você não pode fazer isso." };

  const { data: u } = await admin.auth.admin.getUserById(userId.data);
  const email = u.user?.email;
  if (!email) return { error: "Essa pessoa não tem e-mail cadastrado." };

  const link = await recoveryLink(email, `${await siteUrl()}/auth/callback?next=/definir-senha`);
  if (!link) return { error: "Não foi possível gerar o link. Tente de novo." };

  // Registra o fato, nunca o link.
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "member.access_link",
    entity: "membership",
    entityId: userId.data,
  });
  return { ok: `Mande este link para ${email}. Ele abre a tela de nova senha, vale uma vez e expira:`, link };
}

export async function renameOrganization(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("settings:edit");
  const name = z.string().trim().min(2, "Informe o nome da clínica.").max(120).safeParse(form.get("name"));
  if (!name.success) return { error: name.error.issues[0].message };

  // Cliente do usuário: o próprio RLS também barra quem não é owner/admin.
  const supabase = await createClient();
  const { error } = await supabase.from("organizations").update({ name: name.data }).eq("id", s.org.id);
  if (error) return { error: "Não foi possível salvar." };

  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "organization.renamed",
    entity: "organization",
    entityId: s.org.id,
  });
  revalidatePath("/", "layout");
  return { ok: "Nome atualizado." };
}
