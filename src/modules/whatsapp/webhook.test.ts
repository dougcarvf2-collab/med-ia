import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseWebhook, phoneVariants, statusAdvances, verifySignature, windowOpen } from "./webhook";

const sample = {
  object: "whatsapp_business_account",
  entry: [
    {
      id: "WABA",
      changes: [
        {
          field: "messages",
          value: {
            messaging_product: "whatsapp",
            metadata: { display_phone_number: "5511999990000", phone_number_id: "1234567890" },
            contacts: [{ wa_id: "5511988887777", profile: { name: "Maria" } }],
            messages: [
              { id: "wamid.A", from: "5511988887777", timestamp: "1766340000", type: "text", text: { body: "Oi, quero marcar" } },
              { id: "wamid.B", from: "5511988887777", timestamp: "1766340001", type: "image", image: { id: "x" } },
              { id: "wamid.C", from: "5511988887777", timestamp: "1766340002", type: "interactive", interactive: { button_reply: { title: "Confirmar" } } },
            ],
            statuses: [
              { id: "wamid.OUT", status: "read", timestamp: "1766340003", recipient_id: "5511988887777" },
              { id: "wamid.OUT2", status: "failed", timestamp: "1766340004", errors: [{ code: 131047, title: "Re-engagement message" }] },
              { id: "wamid.OUT3", status: "deleted", timestamp: "1766340005" },
            ],
          },
        },
      ],
    },
  ],
};

describe("assinatura da Meta", () => {
  const body = JSON.stringify(sample);
  const sig = "sha256=" + createHmac("sha256", "segredo").update(body).digest("hex");
  it("aceita a assinatura certa", () => expect(verifySignature(body, sig, "segredo")).toBe(true));
  it("recusa corpo alterado, segredo errado, cabeçalho ausente ou segredo vazio", () => {
    expect(verifySignature(body + " ", sig, "segredo")).toBe(false);
    expect(verifySignature(body, sig, "outro")).toBe(false);
    expect(verifySignature(body, null, "segredo")).toBe(false);
    expect(verifySignature(body, "sha256=abc", "segredo")).toBe(false);
    expect(verifySignature(body, sig, "")).toBe(false);
  });
});

describe("leitura do webhook", () => {
  const r = parseWebhook(sample);
  it("lê texto, botão e marca mídia como não suportada", () => {
    expect(r.messages.map((m) => [m.waMessageId, m.kind, m.body])).toEqual([
      ["wamid.A", "text", "Oi, quero marcar"],
      ["wamid.B", "unsupported", "[imagem recebido — abra no celular da clínica]"],
      ["wamid.C", "text", "Confirmar"],
    ]);
    expect(r.messages[0]).toMatchObject({ phoneNumberId: "1234567890", from: "5511988887777", name: "Maria" });
    expect(r.messages[0].at.toISOString()).toBe(new Date(1766340000 * 1000).toISOString());
  });
  it("lê status e ignora os desconhecidos", () => {
    expect(r.statuses.map((s) => [s.waMessageId, s.status, s.error])).toEqual([
      ["wamid.OUT", "read", null],
      ["wamid.OUT2", "failed", "131047 Re-engagement message"],
    ]);
  });
  it("formato estranho não quebra", () => {
    expect(parseWebhook({ foo: 1 })).toEqual({ messages: [], statuses: [] });
    expect(parseWebhook(null)).toEqual({ messages: [], statuses: [] });
  });
});

describe("regras", () => {
  it("janela de 24h", () => {
    const now = Date.parse("2026-12-21T12:00:00Z");
    expect(windowOpen("2026-12-20T12:30:00Z", now)).toBe(true);
    expect(windowOpen("2026-12-20T11:59:00Z", now)).toBe(false);
    expect(windowOpen(null, now)).toBe(false);
  });
  it("status só avança", () => {
    expect(statusAdvances("sent", "delivered")).toBe(true);
    expect(statusAdvances("read", "delivered")).toBe(false);
    expect(statusAdvances("sent", "failed")).toBe(true);
    expect(statusAdvances("read", "failed")).toBe(false);
    expect(statusAdvances("failed", "read")).toBe(false);
  });
  it("celular com e sem o 9", () => {
    expect(phoneVariants("5511988887777")).toEqual(["5511988887777", "551188887777"]);
    expect(phoneVariants("551188887777")).toEqual(["551188887777", "5511988887777"]);
    expect(phoneVariants("14155550123")).toEqual(["14155550123"]);
  });
});
