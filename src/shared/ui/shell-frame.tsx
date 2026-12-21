"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./icons";

/** Controla a gaveta do menu no celular. O conteúdo vem do servidor. */
export function ShellFrame({
  sidebar,
  top,
  children,
}: {
  sidebar: React.ReactNode;
  top: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="shell" data-open={open}>
      <aside className="side" id="menu-principal">
        {sidebar}
      </aside>
      <button className="scrim" aria-label="Fechar menu" onClick={() => setOpen(false)} tabIndex={-1} />
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <header className="top">
          <button
            className="btn ghost icon menu"
            aria-label="Abrir menu"
            aria-expanded={open}
            aria-controls="menu-principal"
            onClick={() => setOpen(true)}
          >
            <Icon name="menu" />
          </button>
          {top}
        </header>
        <main className="page">{children}</main>
      </div>
    </div>
  );
}
