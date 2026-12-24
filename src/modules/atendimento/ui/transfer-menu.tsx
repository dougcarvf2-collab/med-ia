"use client";

import { useTransition } from "react";
import { assignConversation, takeConversation } from "../actions";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { Icon } from "@/shared/ui/icons";

/** Assumir ou transferir a conversa, em qualquer tamanho de tela. */
export function TransferMenu({
  id,
  assignee,
  canTake,
  members,
}: {
  id: string;
  assignee: string | null;
  canTake: boolean;
  members: { id: string; name: string }[];
}) {
  const [pending, start] = useTransition();
  const run = (action: (form: FormData) => Promise<void>, to?: string) => () => {
    const form = new FormData();
    form.set("id", id);
    if (to) form.set("assignee", to);
    start(() => action(form));
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon-sm" type="button" aria-label="Transferir conversa" disabled={pending}>
          <Icon name="more" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[60dvh] w-60 overflow-y-auto">
        {canTake && <DropdownMenuItem onSelect={run(takeConversation)}>Assumir conversa</DropdownMenuItem>}
        <DropdownMenuLabel>Transferir para</DropdownMenuLabel>
        {[{ id: "none", name: "Sem responsável" }, ...members].map((m) => {
          const now = m.id === (assignee ?? "none");
          return (
            <DropdownMenuItem key={m.id} disabled={now} onSelect={run(assignConversation, m.id)}>
              <span className="min-w-0 flex-1 truncate">{m.name}</span>
              {now && <Icon name="check" size={16} />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
