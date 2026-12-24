import { ClinicMenu } from "./clinic-menu";
import { Icon, type IconName } from "./icons";
import { SearchInput } from "./input";
import { Logo } from "./logo";
import { NavLink } from "./nav-link";
import { ShellFrame } from "./shell-frame";
import { UserMenu } from "./user-menu";

export type NavItem = { href: string; label: string; icon: IconName };
export type NavSection = { label?: string; items: NavItem[]; soon?: { label: string; icon: IconName }[] };

export function Shell({
  title,
  sections,
  user,
  subtitle,
  badge,
  search = false,
  clinic,
  children,
}: {
  title: string;
  sections: NavSection[];
  user: string;
  subtitle?: string;
  badge?: string;
  /** Busca de contatos no topo (só nas telas da clínica). */
  search?: boolean;
  /** Clínicas que a pessoa pode abrir (mostra a troca quando há mais de uma). */
  clinic?: { current: string; clinics: { id: string; name: string }[]; manage?: string };
  children: React.ReactNode;
}) {
  const sidebar = (
    <>
      <Logo onDark className="mx-2 mb-4 shrink-0 self-start" />
      <ClinicMenu title={title} badge={badge} {...clinic} />
      <nav aria-label="Menu principal" className="flex flex-col gap-1">
        {sections.map((s, i) => (
          <div key={i} className="flex flex-col gap-1">
            {s.label && <div className="px-3 pt-4 pb-1 text-xs font-medium opacity-80">{s.label}</div>}
            {s.items.map((it) => (
              <NavLink key={it.href} href={it.href} icon={it.icon}>
                {it.label}
              </NavLink>
            ))}
            {s.soon?.map((it) => (
              <span
                key={it.label}
                className="flex min-h-10 items-center gap-3 px-3 font-medium opacity-60"
                aria-disabled="true"
                title="Chega nas próximas etapas"
              >
                <Icon name={it.icon} />
                <span>{it.label}</span>
                <span className="ml-auto rounded-full border border-sidebar-border px-2 text-[11px] leading-4.5">
                  Em breve
                </span>
              </span>
            ))}
          </div>
        ))}
      </nav>
    </>
  );

  const top = (
    <>
      {search ? (
        <form action="/contatos" role="search" className="w-full max-w-sm">
          <SearchInput
            name="q"
            placeholder="Buscar contato"
            aria-label="Buscar contato por nome ou telefone"
            className="border-transparent bg-muted shadow-none"
          />
        </form>
      ) : (
        <span className="truncate font-semibold">{title}</span>
      )}
      <span className="flex-1" />
      <UserMenu name={user} subtitle={subtitle} />
    </>
  );

  return (
    <ShellFrame sidebar={sidebar} top={top}>
      {children}
    </ShellFrame>
  );
}
