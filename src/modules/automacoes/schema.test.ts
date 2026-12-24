import { describe, expect, it } from "vitest";
import { MODELS, readRuleForm, reminderForm, ruleWhen, type Rule } from "./schema";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  Object.entries({ name: "Teste", kind: "agendamento", on_appointment: "marcado", message: "Olá, {nome}!", ...o }).forEach(([k, v]) => f.set(k, v));
  return readRuleForm(f);
};
const id = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const error = (r: ReturnType<typeof form>) => r.error?.issues[0].message;

describe("formulário da automação", () => {
  it("guarda só o que vale para o gatilho", () => {
    const r = form({ kind: "etiqueta", label: `wa:${id}`, keywords: "a, b", on_status: "novo" });
    expect(r.data).toMatchObject({ label_id: id, tag_id: null, keywords: [], on_status: null, on_appointment: null, active: false });
    expect(form({ kind: "etiqueta", label: id }).data).toMatchObject({ label_id: null, tag_id: id });
  });
  it("separa e limpa as palavras", () => {
    expect(form({ kind: "palavra", keywords: "endereço, onde fica\nendereço;; " }).data?.keywords).toEqual(["endereço", "onde fica"]);
    expect(error(form({ kind: "palavra", keywords: "?!" }))).toMatch(/letras/);
  });
  it("recusa gatilho ou ação faltando", () => {
    expect(error(form({ kind: "etiqueta" }))).toMatch(/etiqueta/);
    expect(error(form({ kind: "outro" }))).toMatch(/Escolha/);
    expect(error(form({ message: "  " }))).toMatch(/ação/);
    expect(form({ message: "", set_status: "paciente" }).success).toBe(true);
    expect(error(form({ kind: "status", on_status: "novo", set_status: "novo" }))).toMatch(/situação/);
  });
  it("só aceita campos que existem para o gatilho", () => {
    expect(form({ message: "{dia} {hora}" }).success).toBe(true);
    expect(error(form({ kind: "sem_resposta", message: "{dia}" }))).toMatch(/agenda/);
    expect(error(form({ message: "{telefone}" }))).toMatch(/telefone/);
    expect(reminderForm.safeParse({ reminder_enabled: true, reminder_hour: "10", reminder_text: "Olá, {fulano}, tudo bem?" }).success).toBe(false);
  });
});

it("os modelos prontos passam na validação", () => {
  for (const { rule } of Object.values(MODELS)) {
    const o: Record<string, string> = { label: id };
    for (const [k, v] of Object.entries(rule)) if (k !== "new_only") o[k] = String(v);
    if (rule.kind === "palavra") o.message = "Rua X, 10.";
    expect(form(o).error?.issues, rule.name).toBeUndefined();
  }
});

it("descreve o gatilho", () => {
  const base = { ...form({}).data!, id } as Rule;
  expect(ruleWhen(base, null)).toBe("Quando um horário é marcado");
  expect(ruleWhen({ ...base, kind: "etiqueta" }, null)).toMatch(/apagada/);
  expect(ruleWhen({ ...base, kind: "sem_resposta", wait_hours: 1, only_status: "novo" }, null)).toBe("Depois de 1 hora sem resposta, só em Novo");
});
