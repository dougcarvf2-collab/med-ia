"use client";

import { ChevronDown, LogOut, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";
import { logout } from "@/core/auth/actions";
import { Avatar } from "./avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu";

export function UserMenu({ name, subtitle }: { name: string; subtitle?: string }) {
  const [pending, start] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Conta de ${name}`}
        disabled={pending}
        className="flex shrink-0 items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-accent data-[state=open]:bg-accent"
      >
        <Avatar name={name} size="sm" />
        <span className="hidden max-w-44 flex-col leading-4 md:flex">
          <span className="truncate text-[13px] font-semibold">{name}</span>
          {subtitle && <span className="truncate text-xs text-muted-foreground">{subtitle}</span>}
        </span>
        <ChevronDown className="hidden size-4 text-muted-foreground md:block" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <span className="block truncate text-[13px] font-semibold text-foreground">{name}</span>
          {subtitle}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/seguranca">
            <ShieldCheck className="size-4" aria-hidden="true" /> Segurança do acesso
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => start(() => logout())}>
          <LogOut className="size-4" aria-hidden="true" /> Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
