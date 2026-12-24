"use client";

import { useRouter } from "next/navigation";
import { AlertDialog } from "radix-ui";
import { useState, useTransition } from "react";
import { assignConversation, deleteConversation, takeConversation } from "../actions";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { Icon } from "@/shared/ui/icons";

/** Assumir, transferir ou apagar a conversa, em qualquer tamanho de tela. */
export function TransferMenu({
  id,
  assignee,
  canTake,
  canAssign,
  members,
  name,
  deleteBack,
}: {
  id: string;
  assignee: string | null;
  canTake: boolean;
  canAssign: boolean;
  members: { id: string; name: string }[];
  /** Nome do contato, para a confirmação. */
  name: string;
  /** Para onde ir depois de apagar. Sem isto, a pessoa não pode apagar. */
  deleteBack: string | null;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const run = (action: (form: FormData) => Promise<void>, to?: string) => () => {
    const form = new FormData();
    form.set("id", id);
    if (to) form.set("assignee", to);
    start(() => action(form));
  };
  const remove = () => {
    setError(undefined);
    start(async () => {
      const r = await deleteConversation(id).catch(() => ({ error: "Não foi possível apagar. Tente de novo." }));
      if (r.error) setError(r.error);
      else router.replace(deleteBack!);
    });
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon-sm" type="button" aria-label="Mais opções da conversa" disabled={pending}>
            <Icon name="more" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[60dvh] w-60 overflow-y-auto">
          {canTake && <DropdownMenuItem onSelect={run(takeConversation)}>Assumir conversa</DropdownMenuItem>}
          {canAssign && <DropdownMenuLabel>Transferir para</DropdownMenuLabel>}
          {canAssign && [{ id: "none", name: "Sem responsável" }, ...members].map((m) => {
            const now = m.id === (assignee ?? "none");
            return (
              <DropdownMenuItem key={m.id} disabled={now} onSelect={run(assignConversation, m.id)}>
                <span className="min-w-0 flex-1 truncate">{m.name}</span>
                {now && <Icon name="check" size={16} />}
              </DropdownMenuItem>
            );
          })}
          {canAssign && deleteBack && <DropdownMenuSeparator />}
          {deleteBack && (
            <DropdownMenuItem
              className="text-destructive"
              onSelect={() => {
                setError(undefined);
                setAsking(true);
              }}
            >
              <Icon name="trash" size={16} />
              Apagar conversa
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog.Root open={asking} onOpenChange={(open) => !pending && setAsking(open)}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-xl border bg-card p-5 shadow-lg">
            <AlertDialog.Title className="text-lg font-semibold [overflow-wrap:anywhere]">
              Apagar a conversa com {name}?
            </AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">
              As mensagens somem do MED.IA para toda a equipe, e o que está agendado ou ainda não saiu nesta conversa não será
              enviado. Não dá para desfazer. O contato continua cadastrado, e a conversa no WhatsApp do celular não é apagada.
            </AlertDialog.Description>
            {error && (
              <Alert role="alert" tone="err">
                {error}
              </Alert>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button variant="outline" type="button" disabled={pending}>
                  Cancelar
                </Button>
              </AlertDialog.Cancel>
              <Button variant="destructive" type="button" disabled={pending} onClick={remove}>
                {pending ? "Apagando…" : "Apagar conversa"}
              </Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}
