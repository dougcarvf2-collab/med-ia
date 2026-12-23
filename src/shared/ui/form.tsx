"use client";

import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/core/auth/actions";
import { Alert } from "./alert";
import { Button } from "./button";
import { cn } from "./cn";
import { CopyLink } from "./copy-link";
import { FormField, Input } from "./input";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

/** Formulário com mensagem de erro/sucesso e botão que se desativa durante o envio. */
export function Form({
  action,
  submit,
  children,
  className,
  variant = "primary",
  size,
  submitClassName,
}: {
  action: Action;
  submit: string;
  children: ReactNode;
  className?: string;
  /** Um botão primário por área: formulários secundários usam "secondary". */
  variant?: "primary" | "secondary";
  size?: "sm";
  submitClassName?: string;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <form action={run} className={className ?? "flex flex-col gap-4"} noValidate>
      {children}
      {state?.error && (
        <Alert role="alert" tone="err">
          {state.error}
        </Alert>
      )}
      {state?.ok && (
        <Alert role="status" tone="ok">
          {state.ok}
        </Alert>
      )}
      {state?.link && <CopyLink href={state.link} />}
      <Button
        type="submit"
        disabled={pending}
        variant={variant === "primary" ? "default" : "outline"}
        size={size}
        className={cn("self-start", submitClassName)}
      >
        {pending ? "Aguarde…" : submit}
      </Button>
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
    <FormField label={label}>
      <Input
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        placeholder={placeholder}
      />
    </FormField>
  );
}
