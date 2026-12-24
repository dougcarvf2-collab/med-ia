import { requireOrgSession } from "@/core/auth/session";
import { PLANS, ROLE_LABEL, can } from "@/core/permissions";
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
        ...(can(s.role, "crm:edit") ? [{ href: "/contatos/quadro", label: "Quadro", icon: "board" as const }] : []),
        { href: "/agenda", label: "Agenda", icon: "cal" },
        ...(can(s.role, "campaigns:manage") ? [{ href: "/campanhas", label: "Campanhas", icon: "send" as const }] : []),
        ...(can(s.role, "automations:manage") ? [{ href: "/automacoes", label: "Automações", icon: "zap" as const }] : []),
        ...(can(s.role, "ai:manage") ? [{ href: "/assistente", label: "Assistente", icon: "bot" as const }] : []),
      ],
    },
    {
      label: "Gestão",
      items: [
        ...(can(s.role, "team:view") ? [{ href: "/equipe", label: "Equipe", icon: "team" as const }] : []),
        ...(can(s.role, "settings:edit")
          ? [{ href: "/configuracoes", label: "Configurações", icon: "gear" as const }]
          : []),
        ...(s.alphaAccount ? [{ href: "/clinicas", label: "Minhas clínicas", icon: "shield" as const }] : []),
        ...(s.isMaster ? [{ href: "/admin", label: "Administração MED.IA", icon: "shield" as const }] : []),
      ],
    },
  ];
  const access = { team: ROLE_LABEL[s.role], alpha: "Alpha", master: "Admin master" }[s.access];
  const manage = s.isMaster ? "/admin" : s.alphaAccount ? "/clinicas" : undefined;
  return (
    <Shell
      title={s.org.name}
      sections={sections.filter((x) => x.items.length > 0)}
      user={s.fullName}
      subtitle={access}
      search
      clinic={{ current: s.org.id, clinics: s.clinics, manage }}
      badge={`Plano ${PLANS[s.org.plan].label}`}
    >
      <ClinicGuard current={s.org.id} />
      {children}
    </Shell>
  );
}
