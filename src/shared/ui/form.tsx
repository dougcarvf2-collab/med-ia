"use client";

import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/core/auth/actions";
import { CopyLink } from "./copy-link";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

/** Formulário com mensagem de erro/sucesso e botão que se desativa durante o envio. */
export function Form({
  action,
  submit,
  children,
  className,
  variant = "primary",
  size,
}: {
  action: Action;
  submit: string;
  children: ReactNode;
  className?: string;
  /** Um botão primário por área: formulários secundários usam "secondary". */
  variant?: "primary" | "secondary";
  size?: "sm";
}) {
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <form action={run} className={className ?? "stack"} noValidate>
      {children}
      {state?.error && (
        <p role="alert" className="msg err">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="msg ok">
          {state.ok}
        </p>
      )}
      {state?.link && <CopyLink href={state.link} />}
      <button
        className={["btn", variant === "primary" && "primary", size].filter(Boolean).join(" ")}
        type="submit"
        disabled={pending}
      >
        {pending ? "Aguarde…" : submit}
      </button>
    </form>
  );
}

export function Field({
  label,
  name,
  type = "text",
  autoComplete,
  defaultValue,
  placeholder,
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  defaultValue?: string;
  placeholder?: string;
}) {
  return (
    <label className="field">
      {label}
      <input
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        placeholder={placeholder}
      />
    </label>
  );
}
