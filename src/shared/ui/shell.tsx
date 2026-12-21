import { logout } from "@/core/auth/actions";
import { NavLink } from "./nav-link";

export type NavItem = { href: string; label: string };

export function Shell({
  title,
  items,
  user,
  children,
}: {
  title: string;
  items: NavItem[];
  user: string;
  children: React.ReactNode;
}) {
  return (
    <div className="shell">
      <aside className="side">
        <div className="logo">{title}</div>
        <nav aria-label="Menu principal" style={{ display: "contents" }}>
          {items.map((i) => (
            <NavLink key={i.href} href={i.href}>
              {i.label}
            </NavLink>
          ))}
        </nav>
        <div style={{ flex: 1 }} />
        <div className="mut" style={{ padding: "8px 12px", fontSize: 12 }}>
          {user}
        </div>
        <form action={logout}>
          <button className="btn sm" type="submit" style={{ width: "100%" }}>
            Sair
          </button>
        </form>
      </aside>
      <main className="page">{children}</main>
    </div>
  );
}
