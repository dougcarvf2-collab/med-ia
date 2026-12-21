import { requireOrgSession } from "@/core/auth/session";
import { ROLE_LABEL, can } from "@/core/permissions";
import { Shell, type NavSection } from "@/shared/ui/shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireOrgSession("dashboard:view");
  const sections: NavSection[] = [
    {
      items: [
        { href: "/painel", label: "Visão geral", icon: "home" },
        { href: "/atendimento", label: "Atendimento", icon: "chat" },
        { href: "/contatos", label: "Contatos", icon: "users" },
      ],
      // Etapas 07 e 08 do roadmap: aparecem para a equipe saber o que vem.
      soon: [
        { label: "Agenda", icon: "cal" },
        { label: "Automações", icon: "zap" },
      ],
    },
    {
      label: "Gestão",
      items: [
        { href: "/equipe", label: "Equipe", icon: "team" },
        ...(can(s.role, "settings:edit")
          ? [{ href: "/configuracoes", label: "Configurações", icon: "gear" as const }]
          : []),
        ...(s.isSuperAdmin ? [{ href: "/admin", label: "Super Admin", icon: "shield" as const }] : []),
      ],
    },
  ];
  return (
    <Shell
      title={s.org.name}
      sections={sections}
      user={s.fullName}
      subtitle={ROLE_LABEL[s.role]}
      badge={s.org.plan === "start" ? "Plano Start" : "Plano Professional"}
    >
      {children}
    </Shell>
  );
}
