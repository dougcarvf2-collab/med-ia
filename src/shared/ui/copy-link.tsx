"use client";

import { useState } from "react";

/** Mostra um link com botão de copiar (e de compartilhar, no celular). */
export function CopyLink({ href }: { href: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <code
        className="mono small"
        style={{
          background: "var(--soft)",
          border: "1px solid var(--bd)",
          borderRadius: 8,
          padding: "8px 10px",
          overflowWrap: "anywhere",
        }}
      >
        {href}
      </code>
      <div className="row" style={{ gap: 8 }}>
        <button
          type="button"
          className="btn sm"
          onClick={async () => {
            await navigator.clipboard.writeText(href);
            setCopied(true);
          }}
        >
          {copied ? "Copiado" : "Copiar link"}
        </button>
        <a
          className="btn sm"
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
