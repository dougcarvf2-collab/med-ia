import { describe, expect, it } from "vitest";
import { audienceOf, firstName, isOptOutReply, readCampaignForm, renderBody } from "./schema";

const form = (o: Record<string, string | string[]>) => {
  const f = new FormData();
  const base = {
    name: "Retorno de dezembro",
    templateName: "lembrete_retorno",
    bodyPreview: "Olá, {{1}}! Está na hora do seu retorno.",
    usesName: "on",
  };
  Object.entries({ ...base, ...o }).forEach(([k, v]) =>
    Array.isArray(v) ? v.forEach((x) => f.append(k, x)) : f.set(k, v),
  );
  return f;
};

describe("campanhas", () => {
  it("prévia com o primeiro nome", () => {
    expect(firstName("Dra. Ana Souza")).toBe("Ana");
    expect(renderBody("Olá, {{1}}!", "Mariana Costa", true)).toBe("Olá, Mariana!");
    expect(renderBody("Aviso geral", "Mariana", false)).toBe("Aviso geral");
  });
  it("reconhece pedido de descadastro", () => {
    expect(isOptOutReply("SAIR")).toBe(true);
    expect(isOptOutReply("  Não quero receber! ")).toBe(true);
    expect(isOptOutReply("Quero sair às 10h")).toBe(false);
    expect(isOptOutReply("ok")).toBe(false);
    expect(isOptOutReply("Cancelar")).toBe(false); // é sobre a consulta
  });
  it("lê o formulário com público e agendamento", () => {
    const r = readCampaignForm(
      form({ statuses: ["paciente", "agendado"], scheduleDay: "2099-01-10", scheduleTime: "09:00" }),
    );
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.audience).toEqual({ statuses: ["paciente", "agendado"] });
      expect(r.data.scheduledAt).toBe("2099-01-10T12:00:00.000Z");
    }
  });
  it("recusa modelo inválido, {{1}} faltando e agendamento no passado", () => {
    expect(readCampaignForm(form({ templateName: "Meu Modelo" })).success).toBe(false);
    expect(readCampaignForm(form({ bodyPreview: "Sem nome" })).success).toBe(false);
    expect(readCampaignForm(form({ scheduleDay: "2020-01-01", scheduleTime: "09:00" })).success).toBe(false);
    expect(readCampaignForm(form({ scheduleDay: "2099-01-01" })).success).toBe(false);
  });
  it("pelo WhatsApp Web o texto é livre, sem modelo da Meta", () => {
    const r = readCampaignForm(form({ templateName: "" }), "web");
    expect(r.success && r.data.templateName).toBe(null);
    expect(readCampaignForm(form({ templateName: "" }), "cloud").success).toBe(false);
  });
  it("etiquetas do WhatsApp só valem pelo WhatsApp Web", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const web = readCampaignForm(form({ labelIds: [id], dayOnly: "on" }), "web");
    expect(web.success && web.data.audience).toEqual({ labelIds: [id] });
    expect(web.success && web.data.dayOnly).toBe(true);
    const cloud = readCampaignForm(form({ labelIds: [id] }), "cloud");
    expect(cloud.success && cloud.data.audience).toEqual({});
    // Etiqueta inválida não pode virar "todos os contatos".
    expect(audienceOf({ labelIds: ["x"] }).labelIds).toEqual([]);
  });
  it("não cumprimenta pelo nome provisório", () => {
    expect(renderBody("Olá, {{1}}!", "WhatsApp 1234", true)).toBe("Olá, tudo bem!");
  });
  it("público vindo do banco é saneado", () => {
    expect(audienceOf({ statuses: ["paciente", "hack"], tagIds: ["x"] })).toEqual({
      statuses: ["paciente"],
      tagIds: [],
    });
    expect(audienceOf(null)).toEqual({ statuses: [], tagIds: [] });
  });
});
