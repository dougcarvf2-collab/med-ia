"use client";

import { useActionState } from "react";
import { CodeBox } from "@/shared/ui/copy-link";
import { Alert } from "@/shared/ui/alert";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Form } from "@/shared/ui/form";
import { CodeField } from "./code-field";
import { confirmMfa, startMfa } from "./mfa-actions";

/** Cadastro do aplicativo de códigos: QR code para ler com o celular ou, no próprio celular, o botão e a chave. */
export function MfaSetup({ label, next }: { label: string; next?: string }) {
  const [state, start, pending] = useActionState(startMfa, undefined);
  if (!state?.factorId)
    return (
      <form action={start} className="flex flex-col gap-4">
        {state?.error && (
          <Alert role="alert" tone="err">
            {state.error}
          </Alert>
        )}
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Aguarde…" : label}
        </Button>
      </form>
    );
  return (
    <div className="flex flex-col gap-5">
      <ol className="flex list-decimal flex-col gap-4 pl-5 marker:font-semibold">
        <li>Instale um aplicativo de códigos, como Google Authenticator ou Microsoft Authenticator.</li>
        <li>
          <div className="flex flex-col gap-3">
            <span>No aplicativo, escolha adicionar conta e leia este QR code.</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={state.qr} alt="QR code para o aplicativo de códigos" className="size-44 self-center rounded-lg bg-white p-2" />
            <span>Está no próprio celular? Abra direto no aplicativo ou copie a chave.</span>
            <a href={state.uri} className={buttonVariants({ variant: "outline", size: "sm", className: "self-start" })}>
              Abrir no aplicativo
            </a>
            <CodeBox>{state.secret}</CodeBox>
          </div>
        </li>
        <li>Digite o código que aparecer.</li>
      </ol>
      <Form action={confirmMfa} submit="Confirmar código" submitClassName="w-full">
        <input type="hidden" name="factorId" value={state.factorId} />
        {next && <input type="hidden" name="next" value={next} />}
        <CodeField />
      </Form>
    </div>
  );
}
