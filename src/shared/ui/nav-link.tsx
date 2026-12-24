"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

export function NavLink({ href, icon, children }: { href: string; icon: IconName; children: React.ReactNode }) {
  const path = usePathname();
  // O Quadro fica dentro de /contatos, mas tem item próprio no menu.
  const active =
    path === href || (path.startsWith(href + "/") && !(href === "/contatos" && path === "/contatos/quadro"));
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className="group flex min-h-10 items-center gap-3 rounded-lg px-3 font-medium transition-colors hover:bg-sidebar-accent hover:text-sidebar-strong focus-visible:outline-sidebar-primary aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-sidebar-strong"
    >
      <Icon name={icon} className="group-aria-[current=page]:text-sidebar-primary" />
      <span>{children}</span>
    </Link>
  );
}
