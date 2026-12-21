"use client";

import { useActionState, useEffect, useRef } from "react";
import { sendReply } from "../actions";
import { Icon } from "@/shared/ui/icons";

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

  if (disabled) {
    return (
      <div className="comp">
        <p className="msg err" role="status">
          {reason}
        </p>
      </div>
    );
  }
  return (
    <form ref={ref} action={run} className="comp">
      <input type="hidden" name="id" value={id} />
      <div className="qr" aria-label="Respostas rápidas">
        {QUICK.map((q) => (
          <button
            key={q}
            type="button"
            className="chip"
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
        <p role="alert" className="msg err">
          {state.error}
        </p>
      )}
      <div className="row" style={{ alignItems: "flex-end", flexWrap: "nowrap" }}>
        <textarea
          ref={area}
          name="body"
          rows={2}
          maxLength={4096}
          placeholder="Escreva a resposta…"
          aria-label="Mensagem"
          style={{ minHeight: 44 }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button className="btn primary icon" type="submit" disabled={pending} aria-label="Enviar">
          <Icon name="send" />
        </button>
      </div>
    </form>
  );
}
