import { expect, it } from "vitest";
import { contactDocument, type ContactCopy } from "./export";

const base: ContactCopy = {
  clinic: "Clínica & Cia",
  generatedAt: "24/12/2026, 12:00",
  contact: {
    name: "<script>alert(1)</script>", phone: "5581988887777", email: null, status: "novo", source: "agenda",
    notes: null, opt_out: true, created_at: "2026-12-24T15:00:00Z",
  },
  tags: ["Retorno"],
  appointments: [{ starts_at: "2026-12-25T12:00:00Z", duration_min: 30, kind: "retorno", status: "confirmado", notes: null }],
  messages: [
    { created_at: "2026-12-24T15:00:00Z", direction: "in", body: `oi "tudo" bem?`, status: "received" },
    { created_at: "2026-12-24T15:01:00Z", direction: "out", body: "olá", status: "failed" },
  ],
  scheduled: [],
  events: [{ created_at: "2026-12-24T15:00:00Z", kind: "note", body: "ligou", meta: {} }],
  campaigns: [],
};

it("traz os dados com data de Brasília e sem deixar texto virar código", () => {
  const html = contactDocument(base);
  expect(html).not.toContain("<script>");
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain("oi &quot;tudo&quot; bem?");
  expect(html).toContain("Clínica &amp; Cia");
  expect(html).toContain("(81) 98888-7777");
  expect(html).toContain("25/12/2026, 09:00");
  expect(html).toContain("olá (não enviada)");
  expect(html).toContain("Anotação: ligou");
  expect(html).toContain("Pediu para não receber");
});
