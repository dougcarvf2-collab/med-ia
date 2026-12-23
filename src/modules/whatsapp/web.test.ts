import { describe, expect, it } from "vitest";
import {
  ONLINE_MS,
  cleanPairCode,
  messageDate,
  newPairCode,
  newToken,
  showPairCode,
  syncInput,
  webBody,
  workerToken,
  webMessageId,
  webOnline,
} from "./web";

const msg = { waId: "3EB0ABCDEF", fromMe: false, phone: "5511988887777", at: 1766340000, type: "chat", text: "Oi" };

describe("código de conexão", () => {
  it("aceita o código como aparece na tela, em minúsculas ou com espaço", () => {
    const c = newPairCode();
    expect(c).toMatch(/^[A-HJKMNP-Z2-9]{10}$/);
    expect(cleanPairCode(showPairCode(c).toLowerCase())).toBe(c);
    expect(cleanPairCode(` ${c.slice(0, 5)} ${c.slice(5)} `)).toBe(c);
    expect(cleanPairCode(null)).toBe("");
  });
  it("token longo e diferente a cada vez", () => {
    expect(newToken().length).toBeGreaterThanOrEqual(43);
    expect(newToken()).not.toBe(newToken());
  });
});

describe("troca com a extensão", () => {
  it("completa os campos que faltam", () => {
    expect(syncInput.parse({ state: "desconectado" })).toMatchObject({
      hello: false,
      messages: [],
      results: [],
      statuses: [],
    });
  });
  it("recusa telefone, identificador ou lote inválido", () => {
    const ok = (messages: unknown[]) =>
      syncInput.safeParse({ state: "conectado", phone: "5511999990000", messages }).success;
    expect(ok([msg])).toBe(true);
    expect(ok([{ ...msg, phone: "123-456" }])).toBe(false);
    expect(ok([{ ...msg, waId: "a:b/c" }])).toBe(false);
    expect(ok(Array(21).fill(msg))).toBe(false);
  });
  it("corta texto longo e tira o caractere nulo", () => {
    const r = syncInput.parse({ state: "conectado", messages: [{ ...msg, text: "a\u0000" + "b".repeat(5000) }] });
    expect(r.messages[0].text).toHaveLength(4000);
    expect(r.messages[0].text!.startsWith("ab")).toBe(true);
  });
  it("mídia vira aviso com a legenda", () => {
    expect(webBody({ type: "chat", text: " Oi " })).toEqual({ kind: "text", body: "Oi" });
    expect(webBody({ type: "image", text: "Meu exame" })).toEqual({
      kind: "unsupported",
      body: "[Imagem: veja no WhatsApp] Meu exame",
    });
    expect(webBody({ type: "ptt" }).body).toBe("[Áudio: veja no WhatsApp]");
  });
  it("o identificador separa clínicas e sentido", () => {
    expect(webMessageId("A", true, "X")).not.toBe(webMessageId("B", true, "X"));
    expect(webMessageId("A", true, "X")).not.toBe(webMessageId("A", false, "X"));
  });
  it("relógio adiantado não cria mensagem no futuro", () => {
    expect(messageDate(2_000_000_000, 1_000_000).getTime()).toBe(1_000_000);
  });
});

describe("situação da conexão", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const at = (ms: number) => new Date(now - ms).toISOString();
  it("no ar só com aviso recente e WhatsApp conectado", () => {
    expect(webOnline({ state: "conectado", last_seen_at: at(5_000) }, now)).toBe(true);
    expect(webOnline({ state: "conectado", last_seen_at: at(ONLINE_MS + 1) }, now)).toBe(false);
    expect(webOnline({ state: "numero_diferente", last_seen_at: at(0) }, now)).toBe(false);
    expect(webOnline(null, now)).toBe(false);
  });
});

describe("conector do servidor", () => {
  it("calcula a mesma senha que connector/src/crypto.ts", () => {
    expect(workerToken("chave-de-teste")).toBe("xnHVl93EHK7_LGjLUDLH5F07lMpnvArOj6iImV_uELI");
  });
});
