import { requireOrgSession } from "@/core/auth/session";
import { can } from "@/core/permissions";
import { Shell, type NavItem } from "@/shared/ui/shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireOrgSession("dashboard:view");
  const items: NavItem[] = [
    { href: "/painel", label: "Visão geral" },
    { href: "/contatos", label: "Contatos" },
    { href: "/equipe", label: "Equipe" },
    ...(can(s.role, "settings:edit") ? [{ href: "/configuracoes", label: "Configurações" }] : []),
    ...(s.isSuperAdmin ? [{ href: "/admin", label: "Super Admin" }] : []),
  ];
  return (
    <Shell title={s.org.name} items={items} user={s.fullName}>
      {children}
    </Shell>
  );
}
