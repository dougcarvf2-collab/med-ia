"use client";

import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { buttonVariants } from "./button";
import { cn } from "./cn";
import { BrandArches } from "./logo";

const side = "flex-col gap-1 overflow-y-auto bg-sidebar px-3 py-4 text-sidebar-foreground";

/** Menu fixo no computador e gaveta no celular. O conteúdo vem do servidor. */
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

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      <aside className={cn(side, "sticky top-0 isolate hidden h-dvh lg:flex")}>
        {/* O recorte evita que o desenho crie barra de rolagem no menu. */}
        <span className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <BrandArches className="-right-16 -bottom-10 w-72 text-[#4fd1c9]/7" />
        </span>
        {sidebar}
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-card/90 px-3 backdrop-blur-md sm:px-6">
          <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger
              aria-label="Abrir menu"
              className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "lg:hidden")}
            >
              <Menu className="size-5" aria-hidden="true" />
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
              <Dialog.Content
                aria-describedby={undefined}
                className={cn(
                  side,
                  "fixed inset-y-0 left-0 z-50 flex w-72 shadow-xl duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left",
                )}
              >
                <Dialog.Title className="sr-only">Menu</Dialog.Title>
                {sidebar}
                <Dialog.Close
                  aria-label="Fechar menu"
                  className="absolute top-4 right-3 grid size-9 place-items-center rounded-lg hover:bg-sidebar-accent hover:text-sidebar-strong"
                >
                  <X className="size-5" aria-hidden="true" />
                </Dialog.Close>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          {top}
        </header>
        <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
