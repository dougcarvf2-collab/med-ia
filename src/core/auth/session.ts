import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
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
};

/** Quem está logado, em qual clínica e com qual papel. Uma consulta por requisição. */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: membership }] = await Promise.all([
    supabase.from("profiles").select("full_name,is_super_admin").eq("id", user.id).single(),
    supabase
      .from("memberships")
      .select("role, organizations!inner(id,name,plan,status)")
      .eq("user_id", user.id)
      .eq("organizations.status", "active")
      .order("created_at")
      .limit(1)
      .maybeSingle(),
  ]);

  const org = (membership?.organizations ?? null) as { id: string; name: string; plan: Plan } | null;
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
    isSuperAdmin: profile?.is_super_admin ?? false,
    org: org ? { id: org.id, name: org.name, plan: org.plan } : null,
    role: (membership?.role as Role | undefined) ?? null,
    products,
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
