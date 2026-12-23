"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/infrastructure/supabase/browser";
import { Alert } from "@/shared/ui/alert";

/**
 * Convites e recuperações gerados pelo Supabase chegam com a sessão no fragmento do endereço
 * (#access_token=…&refresh_token=…&type=invite). O servidor não vê o fragmento, então
 * o navegador grava a sessão em cookie e segue para criar a senha.
 */
export function LinkSession({ children }: { children?: React.ReactNode }) {
  const [state, setState] = useState<"idle" | "working" | "error">("idle");

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const access_token = hash.get("access_token");
    const refresh_token = hash.get("refresh_token");
    if (hash.get("error")) {
      history.replaceState(null, "", window.location.pathname);
      setState("error");
      return;
    }
    if (!access_token || !refresh_token) return;
    setState("working");
    const type = hash.get("type");
    history.replaceState(null, "", window.location.pathname); // tira os tokens da barra de endereço
    createClient()
      .auth.setSession({ access_token, refresh_token })
      .then(({ error }) => {
        if (error) return setState("error");
        window.location.replace(
          type === "invite" || type === "recovery" || type === "signup" ? "/definir-senha" : "/painel",
        );
      });
  }, []);

  if (state === "working")
    return (
      <Alert role="status" tone="ok">
        Confirmando seu acesso…
      </Alert>
    );
  if (state === "error")
    return (
      <Alert role="alert" tone="err">
        O link expirou ou já foi usado. Peça um novo convite ou use &quot;Esqueci minha senha&quot;.
      </Alert>
    );
  return <>{children}</>;
}
