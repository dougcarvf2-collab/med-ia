import { describe, expect, it } from "vitest";
import { MAX_REPLIES, costUsd, emergency, finalReply, settingsForm, systemPrompt, type Answer } from "./first-contact";

const s = { assistant_name: "Mia", clinic_info: "Endereço: Rua A, 10", open_hour: 8, close_hour: 18, weekend: false };
const answer = (o: Partial<Answer> = {}): Answer => ({ situacao: "seguir", resposta: "Qual é o seu nome?", nome: "", resumo: "", ...o });

describe("assistente do primeiro contato", () => {
  it("se apresenta como assistente virtual na primeira resposta, sem repetir", () => {
    expect(finalReply(answer(), s, "Clínica A", 0).body).toBe(
      "Olá! Aqui é Mia, assistente virtual da Clínica A.\n\nQual é o seu nome?",
    );
    const own = "Oi! Sou a Mia, assistente virtual. Qual é o seu nome?";
    expect(finalReply(answer({ resposta: own }), s, "Clínica A", 0).body).toBe(own);
    expect(finalReply(answer(), s, "Clínica A", 1)).toEqual({ body: "Qual é o seu nome?", stop: null });
  });
  it("assunto de saúde recebe texto fixo, nunca o da IA, e passa para a equipe", () => {
    for (const situacao of ["clinico", "urgencia"] as const) {
      const r = finalReply(answer({ situacao, resposta: "Tome dipirona." }), s, "Clínica A", 2);
      expect(r.body).not.toContain("dipirona");
      expect(r.body).toContain("192");
      expect(r.stop).toBe(situacao);
    }
  });
  it("reconhece urgência sem depender da IA", () => {
    expect(emergency("Estou com DOR NO PEITO")?.resposta).toContain("192");
    expect(emergency("meu pai não consegue respirar")?.situacao).toBe("urgencia");
    const life = emergency("não quero mais viver")!;
    expect(finalReply(life, s, "Clínica A", 0).body).toContain("188");
    expect(emergency("Quero marcar uma consulta de cardiologia")).toBeNull();
  });
  it("na última resposta permitida passa para a equipe", () => {
    expect(finalReply(answer(), s, "Clínica A", MAX_REPLIES - 1).stop).toBe("limite");
  });
  it("leva só as informações cadastradas e o horário da equipe", () => {
    const p = systemPrompt(s, "Clínica A", new Date("2026-12-24T15:00:00Z"));
    expect(p).toContain("Rua A, 10");
    expect(p).toContain("12:00");
    expect(p).toContain("das 8h às 18h, de segunda a sexta");
  });
  it("não liga sem informações da clínica", () => {
    const form = { ...s, enabled: true, wait_minutes: "3", monthly_limit: "1000" };
    expect(settingsForm.safeParse({ ...form, clinic_info: "Endereço:\nEspecialidades e profissionais:\nConvênios aceitos:" }).success).toBe(false);
    expect(settingsForm.safeParse({ ...form, clinic_info: "Endereço: Rua das Flores, 100, Recife. Dermatologia." }).success).toBe(true);
    expect(settingsForm.safeParse({ ...form, enabled: false, clinic_info: "", open_hour: 18, close_hour: 8 }).success).toBe(false);
  });
  it("calcula o custo pela tabela do modelo", () => {
    expect(costUsd(1500, 300)).toBeCloseTo(0.0003);
  });
});
