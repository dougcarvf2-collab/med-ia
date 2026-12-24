import { requireOrgSession } from "@/core/auth/session";
import { ROLE_LABEL, can } from "@/core/permissions";
import { ClinicGuard } from "@/shared/ui/clinic-menu";
import { Shell, type NavSection } from "@/shared/ui/shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireOrgSession("dashboard:view");
  const sections: NavSection[] = [
    {
      items: [
        { href: "/painel", label: "Visão geral", icon: "home" },
        { href: "/atendimento", label: "Atendimento", icon: "chat" },
        { href: "/contatos", label: "Contatos", icon: "users" },
        { href: "/contatos/quadro", label: "Quadro", icon: "board" },
        { href: "/agenda", label: "Agenda", icon: "cal" },
        ...(can(s.role, "campaigns:manage") ? [{ href: "/campanhas", label: "Campanhas", icon: "send" as const }] : []),
        ...(can(s.role, "ai:manage") ? [{ href: "/assistente", label: "Assistente", icon: "bot" as const }] : []),
      ],
      // Etapa 08 do roadmap: aparece para a equipe saber o que vem.
      soon: [{ label: "Automações", icon: "zap" }],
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
      subtitle={s.visiting ? "Super Admin" : ROLE_LABEL[s.role]}
      search
      clinic={{ current: s.org.id, clinics: s.clinics, manage: s.isSuperAdmin }}
      badge={s.org.plan === "start" ? "Plano Start" : "Plano Professional"}
    >
      <ClinicGuard current={s.org.id} />
      {children}
    </Shell>
  );
}
