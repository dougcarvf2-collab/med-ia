"use client";

import { useState } from "react";
import { Button, buttonVariants } from "./button";

export function CodeBox({ children }: { children: React.ReactNode }) {
  return (
    <code className="block rounded-lg border bg-muted px-3 py-2 font-mono text-xs [overflow-wrap:anywhere]">
      {children}
    </code>
  );
}

/** Mostra um link com botão de copiar (e de compartilhar, no celular). */
export function CopyLink({ href }: { href: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <CodeBox>{href}</CodeBox>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            await navigator.clipboard.writeText(href);
            setCopied(true);
          }}
        >
          {copied ? "Copiado" : "Copiar link"}
        </Button>
        <a
          className={buttonVariants({ variant: "outline", size: "sm" })}
          href={`https://wa.me/?text=${encodeURIComponent("Seu acesso ao MED.IA: " + href)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Enviar pelo WhatsApp
        </a>
      </div>
    </div>
  );
}
