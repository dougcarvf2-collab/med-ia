import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CLINIC_COOKIE } from "@/core/organizations/clinic";
import { createClient } from "@/infrastructure/supabase/server";
import { isMfaRequired, mfaState, verifiedFactors, type MfaState } from "@/core/auth/mfa";
import { can, type Permission, type Plan, type Role } from "@/core/permissions";

export type SessionContext = {
  userId: string;
  email: string;
  fullName: string;
  /** Admin master: equipe MED.IA, cuida de todas as contas. */
  isMaster: boolean;
  /** Conta em que a pessoa é Alpha: abre todas as clínicas dela. */
  alphaAccount: { id: string; name: string } | null;
  org: { id: string; name: string; plan: Plan } | null;
  role: Role | null;
  products: string[];
  /** Clínicas que a pessoa pode abrir agora: a dela, as da conta (Alpha) e as com acesso em vigor (admin master). */
  clinics: { id: string; name: string }[];
  /** Alpha ou admin master em clínica da qual não faz parte da equipe: não entra como responsável pelas conversas. */
  visiting: boolean;
  /** Com que acesso está na clínica aberta: da equipe, Alpha da conta ou admin master em um cliente. */
  access: "team" | "alpha" | "master";
  /** Segunda etapa do login. Fora de "ok", nenhuma tela com dados abre (requireLogin). */
  mfa: MfaState;
  /** Admin master, Alpha e responsável só entram com o código do aplicativo, quando o admin master liga essa exigência. */
  mfaRequired: boolean;
  /** Aparelhos com o aplicativo de códigos cadastrado. */
  devices: { id: string; name: string }[];
};

type Org = { id: string; name: string; plan: Plan };

/**
 * Quem está logado, em qual clínica e com qual papel. Uma leitura por requisição.
 * A clínica escolhida vem do cookie, mas só vale se a pessoa tiver acesso a ela (conferido aqui e no RLS).
 */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: memberships }, { data: alpha }] = await Promise.all([
    supabase.from("profiles").select("full_name,is_super_admin").eq("id", user.id).single(),
    supabase
      .from("memberships")
      .select("role, organizations!inner(id,name,plan,status)")
      .eq("user_id", user.id)
      .eq("organizations.status", "active"),
    supabase
      .from("account_members")
      .select("accounts!inner(id,name,plan)")
      .eq("user_id", user.id)
      .eq("accounts.plan", "alpha")
      .maybeSingle(),
  ]);

  const mine = (memberships ?? []).map((m) => ({ ...(m.organizations as unknown as Org), role: m.role as Role }));
  const isMaster = profile?.is_super_admin ?? false;
  const account = alpha?.accounts as unknown as { id: string; name: string } | undefined;
  const administers = isMaster || Boolean(account) || mine.some((o) => o.role === "owner");
  const mfaRequired = administers && (await isMfaRequired(supabase));
  const mfa = await mfaState(supabase, user, mfaRequired);
  const [{ data: network }, { data: entered }] = await Promise.all([
    account
      ? supabase.from("organizations").select("id,name,plan").eq("account_id", account.id).eq("status", "active").order("name").limit(500)
      : { data: [] },
    isMaster
      ? supabase
          .from("platform_access")
          .select("organizations!inner(id,name,plan,status)")
          .eq("user_id", user.id)
          .eq("organizations.status", "active")
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
      : { data: [] },
  ]);
  const inNetwork = (network ?? []) as Org[];
  const visits = (entered ?? []).map((v) => v.organizations as unknown as Org);
  const all = [...new Map([...mine, ...inNetwork, ...visits].map((o) => [o.id, o])).values()];

  const chosen = (await cookies()).get(CLINIC_COOKIE)?.value;
  // Sem escolha, o admin master que não é da equipe de nenhuma clínica vai para o painel dele, não para um cliente.
  const org: Org | null = all.find((o) => o.id === chosen) ?? mine[0] ?? inNetwork[0] ?? null;
  const member = mine.find((o) => o.id === org?.id);
  const isAlphaHere = inNetwork.some((o) => o.id === org?.id);
  const role: Role | null = org ? (isAlphaHere || !member ? "owner" : member.role) : null;
  let products: string[] = [];
  if (org) {
    const { data } = await supabase
      .from("organization_products")
      .select("product_key")
      .eq("organization_id", org.id)
      .eq("enabled", true);
    products = (data ?? []).map((p) => p.product_key);
  }

  return {
    userId: user.id,
    email: user.email ?? "",
    fullName: profile?.full_name ?? user.email ?? "",
    isMaster,
    alphaAccount: account ?? null,
    org: org ? { id: org.id, name: org.name, plan: org.plan } : null,
    role,
    products,
    clinics: all.map(({ id, name }) => ({ id, name })),
    visiting: Boolean(org) && !member,
    access: isAlphaHere ? "alpha" : member || !org ? "team" : "master",
    mfa,
    mfaRequired,
    devices: verifiedFactors(user).map((f) => ({ id: f.id, name: f.friendly_name ?? "Aparelho" })),
  };
});

/** Exige login completo: senha e, para quem tem ou precisa ter, o código do aplicativo. */
export async function requireLogin() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.mfa !== "ok") redirect("/seguranca");
  return s;
}

/** Páginas da clínica: exige login e uma clínica ativa. */
export async function requireOrgSession(permission?: Permission) {
  const s = await requireLogin();
  if (!s.org || !s.role) redirect(s.isMaster ? "/admin" : s.alphaAccount ? "/clinicas" : "/sem-acesso");
  if (permission && !can(s.role, permission)) redirect("/painel");
  return s as SessionContext & { org: NonNullable<SessionContext["org"]>; role: Role };
}

/** Páginas do admin master (equipe MED.IA). */
export async function requireMaster() {
  const s = await requireLogin();
  if (!s.isMaster) redirect("/painel");
  return s;
}

/** Páginas da conta Alpha. */
export async function requireAlpha() {
  const s = await requireLogin();
  if (!s.alphaAccount) redirect("/painel");
  return s as SessionContext & { alphaAccount: NonNullable<SessionContext["alphaAccount"]> };
}
