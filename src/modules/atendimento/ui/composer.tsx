"use client";

import { useActionState, useEffect, useRef } from "react";
import { sendReply } from "../actions";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icons";
import { Textarea } from "@/shared/ui/input";

const QUICK = [
  "Olá! Obrigado pelo contato. Como posso ajudar?",
  "Vou verificar a agenda e já retorno.",
  "Para agendar, me informe o melhor dia e período.",
  "Assuntos clínicos são tratados diretamente com o médico na consulta.",
];

/** Caixa de resposta: Enter envia, Shift+Enter quebra linha; limpa depois do envio. */
export function Composer({ id, disabled, reason }: { id: string; disabled: boolean; reason?: string }) {
  const [state, run, pending] = useActionState(sendReply, undefined);
  const ref = useRef<HTMLFormElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (state && !state.error) ref.current?.reset();
  }, [state]);

  const box = "flex flex-col gap-2.5 border-t bg-card p-3 sm:px-4";
  if (disabled) {
    return (
      <div className={box}>
        <Alert tone="err" role="status">
          {reason}
        </Alert>
      </div>
    );
  }
  return (
    <form ref={ref} action={run} className={box}>
      <input type="hidden" name="id" value={id} />
      <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Respostas rápidas">
        {QUICK.map((q) => (
          <button
            key={q}
            type="button"
            className="h-7.5 shrink-0 rounded-full border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            onClick={() => {
              if (area.current) {
                area.current.value = q;
                area.current.focus();
              }
            }}
          >
            {q.length > 34 ? q.slice(0, 32) + "…" : q}
          </button>
        ))}
      </div>
      {state?.error && (
        <Alert role="alert" tone="err">
          {state.error}
        </Alert>
      )}
      <div className="flex items-end gap-2">
        <Textarea
          ref={area}
          name="body"
          rows={2}
          maxLength={4096}
          placeholder="Escreva a resposta…"
          aria-label="Mensagem"
          className="min-h-11"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <Button size="icon" className="size-11" type="submit" disabled={pending} aria-label="Enviar">
          <Icon name="send" />
        </Button>
      </div>
    </form>
  );
}
