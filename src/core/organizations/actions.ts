"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { createClient } from "@/infrastructure/supabase/server";
import { requireLogin, requireOrgSession, requireMaster } from "@/core/auth/session";
import { audit } from "@/core/audit";
import { PLANS, assignableRoles, managesRole, type Role } from "@/core/permissions";
import type { FormState } from "@/core/auth/actions";
import { siteUrl } from "@/core/site-url";
import { CLINIC_COOKIE } from "./clinic";
import { inviteMessage, inviteOrLink, recoveryLink } from "./invite";

const uuid = z.string().uuid();
const clinicName = z.string().trim().min(2, "Informe o nome da clínica.").max(120);

/** Recusas do banco (migração 0013) em português. */
const REFUSED: [string, string][] = [
  ["clinic_limit_reached", "O plano desta conta permite uma clínica ativa. Suspenda as outras ou mude para o Alpha."],
  ["seat_limit_reached", "A equipe passa do limite de usuários desse plano. Remova alguém antes de mudar."],
  ["clinic_without_owner", "Há clínica sem responsável. Escolha um responsável na equipe dela antes de mudar o plano."],
  ["plan_not_alpha", "Só conta no plano Alpha pode ter pessoas com acesso a todas as clínicas."],
  ["last_owner", "A conta precisa de pelo menos um responsável. Escolha outra pessoa antes."],
  ["memberships_one_clinic", "Esse e-mail já faz parte de outra clínica."],
  ["user_in_other_account", "Esse e-mail já faz parte de outra conta."],
];
const refusal = (message: string, fallback: string) => REFUSED.find(([code]) => message.includes(code))?.[1] ?? fallback;

/* ---------- Admin master ---------- */

export async function createOrganization(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireMaster();
  const parsed = z
    .object({
      name: clinicName,
      plan: z.enum(["start", "premium", "alpha"]),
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
    // desfaz o convite se a conta não nasceu (nunca apaga usuário que já existia)
    if (invited.mode !== "existing") await undoInvite(invited.userId);
    return { error: refusal(error.message, "Não foi possível criar a conta. Nada foi salvo.") };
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
  return { ok: inviteMessage(invited, ownerEmail, "Conta criada."), link: invited.link };
}

export async function setOrganizationStatus(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireMaster();
  const parsed = z
    .object({ id: uuid, status: z.enum(["active", "suspended"]) })
    .safeParse({ id: form.get("id"), status: form.get("status") });
  if (!parsed.success) return { error: "Clínica inválida." };

  const { error } = await createAdminClient()
    .from("organizations")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id);
  if (error) return { error: refusal(error.message, "Não foi possível mudar a situação. Tente de novo.") };

  await audit({
    organizationId: parsed.data.id,
    actorId: actor.userId,
    action: parsed.data.status === "suspended" ? "organization.suspended" : "organization.reactivated",
    entity: "organization",
    entityId: parsed.data.id,
  });
  revalidatePath("/admin", "layout");
  return { ok: undefined };
}

/** Muda o plano da conta. Nada é apagado: o que passa do limite precisa ser resolvido antes. */
export async function changePlan(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireMaster();
  const parsed = z
    .object({ account: uuid, plan: z.enum(["start", "premium", "alpha"]) })
    .safeParse({ account: form.get("account"), plan: form.get("plan") });
  if (!parsed.success) return { error: "Escolha o plano." };
  const { account, plan } = parsed.data;
  const admin = createAdminClient();
  const { error } = await admin.rpc("change_account_plan", { p_account: account, p_plan: plan });
  if (error) return { error: refusal(error.message, "Não foi possível mudar o plano. Tente de novo.") };
  const { data: clinics } = await admin.from("organizations").select("id").eq("account_id", account);
  await Promise.all(
    (clinics ?? []).map((c) =>
      audit({
        organizationId: c.id,
        actorId: actor.userId,
        action: "account.plan_changed",
        entity: "account",
        entityId: account,
        meta: { plan },
      }),
    ),
  );
  revalidatePath("/admin", "layout");
  return { ok: `Plano mudado para ${PLANS[plan].label}.` };
}

/** Liga ou desliga a exigência do código do celular para admin master, Alpha e responsável. */
export async function setMfaRequired(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireMaster();
  const required = form.get("required") === "on";
  const { data, error } = await createAdminClient()
    .from("platform_settings")
    .update({ mfa_required: required, updated_at: new Date().toISOString() })
    .eq("id", true)
    .select("id");
  if (error || !data?.length) return { error: "Não foi possível salvar. Tente de novo." };
  await audit({
    organizationId: null,
    actorId: actor.userId,
    action: "platform.mfa_required",
    entity: "platform_settings",
    meta: { required },
  });
  revalidatePath("/", "layout");
  return { ok: required ? "Código obrigatório ligado." : "Código obrigatório desligado." };
}

/** Classifica uma pessoa da equipe de qualquer clínica: Alpha, responsável, médico ou atendente. */
export async function setMemberRole(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireMaster();
  const parsed = z
    .object({ org: uuid, user: uuid, role: z.enum(["alpha", "owner", "doctor", "attendant"], { message: "Escolha o papel." }) })
    .safeParse({ org: form.get("org"), user: form.get("user"), role: form.get("role") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { org, user, role } = parsed.data;
  const { error } = await createAdminClient().rpc("set_member_role", { p_org: org, p_user: user, p_role: role });
  if (error) return { error: refusal(error.message, "Não foi possível mudar o papel. Tente de novo.") };
  await audit({
    organizationId: org,
    actorId: actor.userId,
    action: "member.role_changed",
    entity: "membership",
    entityId: user,
    meta: { role },
  });
  revalidatePath("/admin", "layout");
  return { ok: "Papel salvo." };
}

/** Entrada do admin master em uma clínica: exige motivo, vale por 8 horas e o banco registra no histórico dela. */
export async function enterClinic(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireMaster();
  const parsed = z
    .object({
      id: uuid,
      reason: z.string().trim().min(5, "Escreva o motivo. A clínica consegue ver.").max(300, "Motivo longo demais."),
    })
    .safeParse({ id: form.get("id"), reason: form.get("reason") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const now = Date.now();
  const { error } = await createAdminClient()
    .from("platform_access")
    .upsert({
      user_id: actor.userId,
      organization_id: parsed.data.id,
      reason: parsed.data.reason,
      created_at: new Date(now).toISOString(),
      expires_at: new Date(now + 8 * 3_600_000).toISOString(),
    });
  if (error) return { error: "Não foi possível abrir a clínica. Tente de novo." };
  await chooseClinic(parsed.data.id);
  redirect("/painel");
}

/* ---------- Conta Alpha ---------- */

/** Nova clínica: o Alpha cria na própria conta; o admin master, em qualquer conta Alpha. */
export async function createClinic(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireLogin();
  const account = s.isMaster ? uuid.safeParse(form.get("account")).data : undefined;
  const target = account ?? s.alphaAccount?.id;
  if (!target) return { error: "Só conta no plano Alpha pode criar mais clínicas." };
  const name = clinicName.safeParse(form.get("name"));
  if (!name.success) return { error: name.error.issues[0].message };

  const { data: orgId, error } = await createAdminClient().rpc("add_clinic", { p_account: target, p_name: name.data });
  if (error) return { error: refusal(error.message, "Não foi possível criar a clínica. Tente de novo.") };
  await audit({
    organizationId: orgId as string,
    actorId: s.userId,
    action: "organization.created",
    entity: "organization",
    entityId: orgId as string,
  });
  revalidatePath("/", "layout");
  return { ok: "Clínica criada. Abra para conectar o WhatsApp e montar a equipe." };
}

/* ---------- Escolha da clínica (quem alcança mais de uma) ---------- */

async function chooseClinic(id: string) {
  (await cookies()).set(CLINIC_COOKIE, id, {
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 365 * 86_400,
    httpOnly: false, // lido pela tela para perceber a troca feita em outra aba (ClinicGuard)
  });
  revalidatePath("/", "layout");
}

export async function openClinic(form: FormData) {
  const s = await requireLogin();
  const clinic = s.clinics.find((c) => c.id === form.get("id"));
  if (!clinic) return;
  await chooseClinic(clinic.id);
  redirect("/painel");
}

/* ---------- Clínica ---------- */

const undoInvite = (userId: string) => createAdminClient().auth.admin.deleteUser(userId);

/** Papel de alguém da equipe. Alpha da conta fica de fora: só o admin master mexe no acesso dele. */
async function manageableRole(orgId: string, userId: string): Promise<Role | null> {
  const admin = createAdminClient();
  const [{ data: target }, { data: alpha, error }] = await Promise.all([
    admin.from("memberships").select("role").eq("organization_id", orgId).eq("user_id", userId).maybeSingle(),
    admin.from("account_members").select("user_id").eq("user_id", userId).maybeSingle(),
  ]);
  return alpha || error ? null : ((target?.role as Role | undefined) ?? null);
}

export async function inviteMember(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("team:manage");
  const parsed = z
    .object({
      email: z.string().trim().toLowerCase().email("E-mail inválido."),
      name: z.string().trim().min(2, "Informe o nome.").max(120),
      role: z.enum(["owner", "doctor", "attendant"]),
    })
    .safeParse({ email: form.get("email"), name: form.get("name"), role: form.get("role") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!assignableRoles(s.role, s.access === "alpha").includes(parsed.data.role)) {
    return { error: "Você não pode atribuir esse papel." };
  }

  // Confere a vaga antes de criar o convite, para não deixar conta órfã.
  const admin = createAdminClient();
  const { count } = await admin
    .from("memberships")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", s.org.id);
  if ((count ?? 0) >= PLANS[s.org.plan].seats)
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
    if (invited.mode !== "existing") await undoInvite(invited.userId);
    return {
      error:
        error.message.includes("organization_id_user_id")
          ? "Essa pessoa já faz parte da equipe."
          : error.message.includes("seat_limit_reached")
            ? "Limite de usuários do plano atingido. Remova alguém ou mude de plano."
            : refusal(error.message, "Não foi possível adicionar a pessoa."),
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
  const target = await manageableRole(s.org.id, userId.data);
  // Só remove quem está abaixo na hierarquia.
  if (!target || !managesRole(s.role, target, s.access === "alpha")) return;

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
  const target = await manageableRole(s.org.id, userId.data);
  // Só para quem está abaixo na hierarquia e na mesma clínica.
  if (!target || !managesRole(s.role, target, s.access === "alpha")) return { error: "Você não pode fazer isso." };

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

/**
 * Tira o código do login de quem perdeu o celular. A pessoa volta a entrar só com a senha e, se administra a
 * clínica, cadastra o aparelho novo na próxima entrada. Admin master (com `org`): qualquer pessoa da clínica.
 */
export async function resetMemberMfa(_: FormState, form: FormData): Promise<FormState> {
  const userId = uuid.safeParse(form.get("userId"));
  const byMaster = uuid.safeParse(form.get("org")).data;
  const s = byMaster ? await requireMaster() : await requireOrgSession("team:manage");
  const orgId = byMaster ?? s.org?.id;
  if (!userId.success || !orgId || userId.data === s.userId) return { error: "Pessoa inválida." };

  const admin = createAdminClient();
  if (byMaster) {
    const { data } = await admin.from("memberships").select("id").eq("organization_id", orgId).eq("user_id", userId.data).maybeSingle();
    if (!data) return { error: "Essa pessoa não está na equipe da clínica." };
  } else {
    const target = await manageableRole(orgId, userId.data);
    if (!target || !s.role || !managesRole(s.role, target, s.access === "alpha")) return { error: "Você não pode fazer isso." };
  }
  const { data: list, error } = await admin.auth.admin.mfa.listFactors({ userId: userId.data });
  if (error) return { error: "Não foi possível tirar o código. Tente de novo." };
  for (const f of list.factors) {
    const { error: failed } = await admin.auth.admin.mfa.deleteFactor({ userId: userId.data, id: f.id });
    if (failed) return { error: "Não foi possível tirar o código. Tente de novo." };
  }
  await audit({ organizationId: orgId, actorId: s.userId, action: "member.mfa_reset", entity: "membership", entityId: userId.data });
  // Sem recarregar a página: o botão sairia junto com o aviso.
  return { ok: "Código retirado. Confirme por telefone que foi a própria pessoa que pediu." };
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
