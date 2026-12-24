"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { scheduleMessage, sendReply } from "../actions";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icons";
import { Input, Textarea } from "@/shared/ui/input";
import { keepValues } from "@/shared/ui/keep-values";

const QUICK = [
  "Olá! Obrigado pelo contato. Como posso ajudar?",
  "Vou verificar a agenda e já retorno.",
  "Para agendar, me informe o melhor dia e período.",
  "Assuntos clínicos são tratados diretamente com o médico na consulta.",
];

/** Agora mais uma hora, no horário de Brasília, no formato do campo de data e hora. */
function inOneHour() {
  return new Date(Date.now() + 3_600_000).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(" ", "T");
}

/** Caixa de resposta: Enter envia, Shift+Enter quebra linha; limpa depois do envio. */
export function Composer({
  id,
  disabled,
  reason,
  canSchedule,
}: {
  id: string;
  disabled: boolean;
  reason?: string;
  canSchedule: boolean;
}) {
  // Com a hora aberta, o mesmo formulário agenda em vez de enviar.
  const sent = useRef<FormData | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [state, run, pending] = useActionState(
    (prev: Awaited<ReturnType<typeof sendReply>>, form: FormData) => {
      sent.current = form;
      return form.has("at") ? scheduleMessage(prev, form) : sendReply(prev, form);
    },
    undefined,
  );
  const ref = useRef<HTMLFormElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!state) return;
    if (state.error) return keepValues(ref.current, sent.current);
    ref.current?.reset();
    setAt(null);
  }, [state]);

  const box = "flex shrink-0 flex-col gap-2.5 border-t bg-card p-2.5 sm:p-3 lg:px-4";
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
      <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [@media(max-height:560px)]:hidden" role="group" aria-label="Respostas rápidas">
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
      {at !== null && (
        <label className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
          Enviar em
          <Input
            type="datetime-local"
            name="at"
            required
            value={at}
            onChange={(e) => setAt(e.target.value)}
            className="h-9 w-auto"
          />
          <span className="text-xs font-normal text-muted-foreground">Horário de Brasília</span>
        </label>
      )}
      <div className="flex items-end gap-2">
        <Textarea
          ref={area}
          name="body"
          rows={1}
          maxLength={4096}
          placeholder="Escreva a resposta…"
          aria-label="Mensagem"
          className="field-sizing-content max-h-32 min-h-11 resize-none"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        {canSchedule && (
          <Button
            size="icon"
            variant="outline"
            className="size-11 rounded-full"
            type="button"
            aria-label={at === null ? "Agendar mensagem" : "Cancelar agendamento"}
            title={at === null ? "Agendar mensagem" : "Voltar a enviar agora"}
            aria-pressed={at !== null}
            onClick={() => setAt(at === null ? inOneHour() : null)}
          >
            <Icon name="clock" />
          </Button>
        )}
        <Button size="icon" className="size-11 rounded-full" type="submit" disabled={pending} aria-label={at === null ? "Enviar" : "Agendar envio"}>
          <Icon name={at === null ? "send" : "check"} />
        </Button>
      </div>
    </form>
  );
}
