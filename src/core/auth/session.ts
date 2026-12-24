import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CLINIC_COOKIE } from "@/core/organizations/clinic";
import { createClient } from "@/infrastructure/supabase/server";
import { can, type Permission, type Plan, type Role } from "@/core/permissions";

export type SessionContext = {
  userId: string;
  email: string;
  fullName: string;
  isSuperAdmin: boolean;
  org: { id: string; name: string; plan: Plan } | null;
  role: Role | null;
  products: string[];
  /** Clínicas que a pessoa pode abrir: as dela e, para o Super Admin, todas as ativas. */
  clinics: { id: string; name: string }[];
  /** Super Admin em uma clínica da qual não faz parte: não entra como responsável pelas conversas. */
  visiting: boolean;
};

type Org = { id: string; name: string; plan: Plan };

/**
 * Quem está logado, em qual clínica e com qual papel. Uma consulta por requisição.
 * A clínica escolhida vem do cookie, mas só vale se a pessoa tiver acesso a ela (conferido aqui e no RLS).
 */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase.from("profiles").select("full_name,is_super_admin").eq("id", user.id).single(),
    supabase
      .from("memberships")
      .select("role, organizations!inner(id,name,plan,status)")
      .eq("user_id", user.id)
      .eq("organizations.status", "active")
      .order("created_at"),
  ]);

  const mine = (memberships ?? []).map((m) => ({ ...(m.organizations as unknown as Org), role: m.role as Role }));
  const isSuperAdmin = profile?.is_super_admin ?? false;
  let all: Org[] = mine;
  if (isSuperAdmin) {
    const { data } = await supabase
      .from("organizations")
      .select("id,name,plan")
      .eq("status", "active")
      .order("name")
      .limit(500);
    all = (data ?? []) as Org[];
  }
  const chosen = (await cookies()).get(CLINIC_COOKIE)?.value;
  const own = mine.find((o) => o.id === chosen);
  const visited = own ? undefined : isSuperAdmin ? all.find((o) => o.id === chosen) : undefined;
  const org: Org | null = own ?? visited ?? mine[0] ?? null;
  const role: Role | null = visited ? "owner" : ((own ?? mine[0])?.role ?? null);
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
    isSuperAdmin,
    org: org ? { id: org.id, name: org.name, plan: org.plan } : null,
    role,
    products,
    clinics: all.map(({ id, name }) => ({ id, name })),
    visiting: Boolean(visited),
  };
});

/** Páginas da clínica: exige login e uma clínica ativa. */
export async function requireOrgSession(permission?: Permission) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.org || !s.role) redirect(s.isSuperAdmin ? "/admin" : "/sem-acesso");
  if (permission && !can(s.role, permission)) redirect("/painel");
  return s as SessionContext & { org: NonNullable<SessionContext["org"]>; role: Role };
}

/** Páginas da equipe central. */
export async function requireSuperAdmin() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.isSuperAdmin) redirect("/painel");
  return s;
}
