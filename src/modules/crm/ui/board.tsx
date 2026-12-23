"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { setContactStatus } from "../actions";
import { CONTACT_STATUS, SOURCE_LABEL, STATUS_LABEL, formatPhone, type ContactStatus } from "../schema";
import type { BoardCard } from "../queries";
import { ArrowRightLeft } from "lucide-react";
import { Avatar } from "@/shared/ui/avatar";
import { TONE_FILL, TagBadge } from "@/shared/ui/badge";
import { cn } from "@/shared/ui/cn";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { STATUS_TONE } from "./contact-fields";

/**
 * Quadro (kanban) de contatos por situação. No computador, arraste o cartão para outra coluna;
 * no celular (ou pelo teclado), use o botão "Mover para". A gravação usa a mesma ação da ficha (RLS no banco).
 */
export function Board({ cards }: { cards: BoardCard[] }) {
  const [, start] = useTransition();
  const [over, setOver] = useState<ContactStatus | null>(null);
  const [view, move] = useOptimistic(cards, (list, m: { id: string; status: ContactStatus }) =>
    list.map((c) => (c.id === m.id ? { ...c, status: m.status } : c)),
  );

  function moveTo(id: string, status: ContactStatus) {
    const card = view.find((c) => c.id === id);
    if (!card || card.status === status) return;
    start(async () => {
      move({ id, status });
      const f = new FormData();
      f.set("id", id);
      f.set("status", status);
      await setContactStatus(f);
    });
  }

  return (
    <div className="-mx-4 grid snap-x snap-mandatory auto-cols-[82vw] grid-flow-col items-start gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:auto-cols-[minmax(196px,1fr)] sm:snap-none sm:px-6">
      {CONTACT_STATUS.map((st) => {
        const col = view.filter((c) => c.status === st);
        return (
          <section
            key={st}
            className={cn(
              "flex min-h-52 snap-center flex-col overflow-hidden rounded-xl border bg-muted/70 transition-colors sm:max-h-[calc(100dvh-250px)]",
              over === st && "border-primary bg-brand-soft",
            )}
            data-s={st}
            aria-label={STATUS_LABEL[st]}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(st);
            }}
            onDragLeave={() => setOver((o) => (o === st ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              moveTo(e.dataTransfer.getData("text/plain"), st);
            }}
          >
            <header className="flex items-center gap-2 px-3.5 pt-3.5 pb-2.5">
              <span className={cn("size-2.5 rounded-full", TONE_FILL[STATUS_TONE[st]])} aria-hidden="true" />
              <h2 className="text-[13px] font-semibold">{STATUS_LABEL[st]}</h2>
              <span className="ml-auto rounded-full bg-card px-2 text-xs leading-5 font-medium text-muted-foreground tabular-nums">
                {col.length}
              </span>
            </header>
            <div className="flex flex-col gap-2 overflow-y-auto px-2 pb-2">
              {col.length === 0 && (
                <p className="rounded-lg border border-dashed border-input px-2 py-8 text-center text-xs text-muted-foreground">
                  Arraste um contato para cá
                </p>
              )}
              {col.map((c) => (
                <article
                  key={c.id}
                  className="flex shrink-0 cursor-grab flex-col gap-2.5 rounded-lg border bg-card p-3 shadow-xs transition-shadow hover:shadow-md active:cursor-grabbing"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", c.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                >
                  <div className="flex items-center gap-2.5">
                    <Avatar name={c.name} size="sm" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <Link href={`/contatos/${c.id}`} className="truncate font-medium hover:text-primary">
                        {c.name}
                      </Link>
                      <span className="text-xs text-muted-foreground tabular-nums">{formatPhone(c.phone)}</span>
                    </div>
                  </div>
                  {c.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {c.tags.map((t) => (
                        <TagBadge key={t.id} color={t.color}>
                          {t.name}
                        </TagBadge>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 border-t pt-2">
                    <span className="truncate text-xs text-muted-foreground">
                      {SOURCE_LABEL[c.source as keyof typeof SOURCE_LABEL] ?? c.source}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label={`Mover ${c.name} para`}
                        className="-my-1 -mr-1.5 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      >
                        <ArrowRightLeft className="size-3.5" aria-hidden="true" /> Mover
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Mover para</DropdownMenuLabel>
                        {CONTACT_STATUS.filter((k) => k !== c.status).map((k) => (
                          <DropdownMenuItem key={k} onSelect={() => moveTo(c.id, k)}>
                            <span className={cn("size-2 rounded-full", TONE_FILL[STATUS_TONE[k]])} aria-hidden="true" />
                            {STATUS_LABEL[k]}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
