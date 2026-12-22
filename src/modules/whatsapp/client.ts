import "server-only";

const graph = () => `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_VERSION || "v24.0"}`;

export type SendResult = { ok: true; waMessageId: string } | { ok: false; error: string };

/** Envia texto pela WhatsApp Cloud API. Nunca registra o token. */
export async function sendText(opts: {
  phoneNumberId: string;
  token: string;
  to: string;
  body: string;
}): Promise<SendResult> {
  return post(opts.phoneNumberId, opts.token, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: opts.to,
    type: "text",
    text: { preview_url: false, body: opts.body },
  });
}

/**
 * Envia um modelo aprovado pela Meta (única forma de escrever fora da janela de 24h).
 * `params` preenche {{1}}, {{2}}… do corpo do modelo, na ordem.
 */
export async function sendTemplate(opts: {
  phoneNumberId: string;
  token: string;
  to: string;
  name: string;
  lang: string;
  params: string[];
}): Promise<SendResult> {
  return post(opts.phoneNumberId, opts.token, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: opts.to,
    type: "template",
    template: {
      name: opts.name,
      language: { code: opts.lang },
      ...(opts.params.length
        ? { components: [{ type: "body", parameters: opts.params.map((text) => ({ type: "text", text })) }] }
        : {}),
    },
  });
}

async function post(phoneNumberId: string, token: string, payload: unknown): Promise<SendResult> {
  try {
    const res = await fetch(`${graph()}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };
    if (res.ok && json.messages?.[0]?.id) return { ok: true, waMessageId: json.messages[0].id };
    return {
      ok: false,
      error: `${json.error?.code ?? res.status} ${json.error?.message ?? "erro da Meta"}`.slice(0, 300),
    };
  } catch {
    return { ok: false, error: "Sem resposta da Meta. Tente de novo." };
  }
}

/** Confere se o número e o token funcionam (lê os dados do número). */
export async function checkConnection(phoneNumberId: string, token: string) {
  try {
    const res = await fetch(`${graph()}/${phoneNumberId}?fields=display_phone_number,verified_name`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { display_phone_number?: string; verified_name?: string };
    return res.ok
      ? { ok: true as const, name: json.verified_name ?? null, phone: json.display_phone_number ?? null }
      : { ok: false as const };
  } catch {
    return { ok: false as const };
  }
}
