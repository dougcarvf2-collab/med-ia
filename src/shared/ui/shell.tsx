import { logout } from "@/core/auth/actions";
import { Icon, type IconName } from "./icons";
import { NavLink } from "./nav-link";
import { ShellFrame } from "./shell-frame";

export type NavItem = { href: string; label: string; icon: IconName };
export type NavSection = { label?: string; items: NavItem[]; soon?: { label: string; icon: IconName }[] };

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export function Shell({
  title,
  sections,
  user,
  subtitle,
  badge,
  children,
}: {
  title: string;
  sections: NavSection[];
  user: string;
  subtitle?: string;
  badge?: string;
  children: React.ReactNode;
}) {
  const sidebar = (
    <>
      <div className="logo">
        <i>{initials(title).slice(0, 1)}</i>
        <span className="ell">{title}</span>
      </div>
      <nav aria-label="Menu principal" style={{ display: "contents" }}>
        {sections.map((s, i) => (
          <div key={i} style={{ display: "contents" }}>
            {s.label && <div className="sep">{s.label}</div>}
            {s.items.map((it) => (
              <NavLink key={it.href} href={it.href} icon={it.icon}>
                {it.label}
              </NavLink>
            ))}
            {s.soon?.map((it) => (
              <span key={it.label} className="nav soon" aria-disabled="true" title="Chega nas próximas etapas">
                <Icon name={it.icon} />
                <span>{it.label}</span>
                <span className="soon-t">Em breve</span>
              </span>
            ))}
          </div>
        ))}
      </nav>
      <div style={{ flex: 1 }} />
      <div className="me">
        <span className="av sm">{initials(user)}</span>
        <span className="who">
          <span className="ell" style={{ fontWeight: 600, fontSize: 13 }}>
            {user}
          </span>
          {subtitle && <span className="mut small ell">{subtitle}</span>}
        </span>
        <form action={logout}>
          <button className="btn ghost icon sm" type="submit" aria-label="Sair" title="Sair" style={{ width: 32 }}>
            <Icon name="out" size={16} />
          </button>
        </form>
      </div>
    </>
  );

  const top = (
    <>
      <span className="ell" style={{ fontWeight: 600 }}>
        {title}
      </span>
      {badge && <span className="badge br plain">{badge}</span>}
      <span className="grow" />
      <span className="av sm" title={user}>
        {initials(user)}
      </span>
    </>
  );

  return (
    <ShellFrame sidebar={sidebar} top={top}>
      {children}
    </ShellFrame>
  );
}
