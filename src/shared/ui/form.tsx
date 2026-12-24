"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import type { FormState } from "@/core/auth/actions";
import { Alert } from "./alert";
import { Button } from "./button";
import { cn } from "./cn";
import { CopyLink } from "./copy-link";
import { FormField, Input } from "./input";
import { keepValues } from "./keep-values";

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
  variant?: "primary" | "secondary" | "destructive";
  size?: "sm";
  submitClassName?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const sent = useRef<FormData | null>(null);
  const [state, run, pending] = useActionState((prev: FormState, form: FormData) => {
    sent.current = form;
    return action(prev, form);
  }, undefined);
  useEffect(() => {
    if (state?.error) keepValues(ref.current, sent.current);
  }, [state]);
  return (
    <form ref={ref} action={run} className={className ?? "flex flex-col gap-4"} noValidate>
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
        variant={variant === "primary" ? "default" : variant === "destructive" ? "destructive" : "outline"}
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
