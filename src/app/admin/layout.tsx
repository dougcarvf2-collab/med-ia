import { requireMaster } from "@/core/auth/session";
import { Shell } from "@/shared/ui/shell";

export default async function MasterLayout({ children }: { children: React.ReactNode }) {
  const s = await requireMaster();
  return (
    <Shell
      title="Administração MED.IA"
      sections={[
        {
          items: [
            { href: "/admin", label: "Contas e clínicas", icon: "shield" },
            ...(s.org ? [{ href: "/painel", label: s.org.name, icon: "home" as const }] : []),
          ],
        },
      ]}
      user={s.fullName}
      subtitle="Admin master"
      badge="Todas as contas"
    >
      {children}
    </Shell>
  );
}
