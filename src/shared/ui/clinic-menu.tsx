"use client";

import { Building2, Check, ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useTransition } from "react";
import { openClinic } from "@/core/organizations/actions";
import { CLINIC_COOKIE } from "@/core/organizations/clinic";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu";

const box = "mb-3 flex w-full items-center gap-3 rounded-lg border border-sidebar-border px-3 py-2.5 text-left";

/** Nome da clínica no menu. Para quem tem mais de uma, troca de clínica. */
export function ClinicMenu({
  title,
  badge,
  current,
  clinics = [],
  manage,
}: {
  title: string;
  badge?: string;
  current?: string;
  clinics?: { id: string; name: string }[];
  /** Endereço da página que administra as clínicas, para quem tem uma. */
  manage?: string;
}) {
  const [pending, start] = useTransition();
  const label = (
    <>
      <Building2 className="size-4.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span className="flex min-w-0 flex-1 flex-col leading-4">
        <span className="truncate text-[13px] font-semibold text-sidebar-strong">{title}</span>
        {badge && <span className="truncate text-xs">{badge}</span>}
      </span>
    </>
  );
  if (clinics.length < 2) return <div className={box}>{label}</div>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={pending}
        aria-label={`Trocar de clínica. Atual: ${title}`}
        className={`${box} transition-colors hover:bg-sidebar-accent disabled:opacity-60`}
      >
        {label}
        <ChevronsUpDown className="size-4 shrink-0" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[60dvh] w-62 overflow-y-auto">
        <DropdownMenuLabel>Trocar de clínica</DropdownMenuLabel>
        {clinics.map((c) => (
          <DropdownMenuItem
            key={c.id}
            disabled={c.id === current}
            className="data-[disabled]:opacity-100"
            onSelect={() => {
              const form = new FormData();
              form.set("id", c.id);
              start(() => openClinic(form));
            }}
          >
            <span className="min-w-0 flex-1 truncate">{c.name}</span>
            {c.id === current && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
        {manage && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href={manage}>Gerenciar clínicas</Link>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const chosenClinic = () => document.cookie.match(new RegExp(`(?:^|; )${CLINIC_COOKIE}=([0-9a-f-]{36})`))?.[1];

/** A clínica foi trocada em outra aba: recarrega esta, para ninguém agir na clínica errada. */
export function ClinicGuard({ current }: { current: string }) {
  useEffect(() => {
    const first = chosenClinic();
    const check = () => {
      if (document.visibilityState === "visible" && chosenClinic() !== first) window.location.assign("/painel");
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [current]);
  return null;
}
