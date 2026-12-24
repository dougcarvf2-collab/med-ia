import { describe, expect, it } from "vitest";
import { PLANS, assignableRoles, can, managesRole } from "./permissions";

describe("permissões", () => {
  it("atendente não gerencia equipe nem configurações", () => {
    expect(can("attendant", "team:manage")).toBe(false);
    expect(can("attendant", "settings:edit")).toBe(false);
  });
  it("owner e admin gerenciam equipe", () => {
    expect(can("owner", "team:manage")).toBe(true);
    expect(can("admin", "team:manage")).toBe(true);
  });
  it("sem papel, nada é permitido", () => {
    expect(can(null, "dashboard:view")).toBe(false);
    expect(can(undefined, "team:view")).toBe(false);
  });
  it("só o Alpha atribui o papel owner pela equipe", () => {
    expect(assignableRoles("owner")).toEqual(["doctor", "attendant"]);
    expect(assignableRoles("admin")).toEqual(["doctor", "attendant"]);
    expect(assignableRoles("doctor")).toEqual([]);
    expect(assignableRoles("attendant")).toEqual([]);
  });
  it("Alpha põe responsável nas clínicas da conta", () => {
    expect(assignableRoles("owner", true)).toContain("owner");
    expect(managesRole("owner", "owner", true)).toBe(true);
    expect(managesRole("owner", "owner")).toBe(false);
  });
  it("administrador antigo é gerido pelo responsável, não por outro administrador", () => {
    expect(managesRole("owner", "admin")).toBe(true);
    expect(managesRole("admin", "admin")).toBe(false);
  });
  it("médico responde e consulta, mas não cadastra, não marca horário nem distribui conversas", () => {
    expect(can("doctor", "inbox:reply")).toBe(true);
    expect(can("doctor", "agenda:view")).toBe(true);
    for (const p of ["agenda:edit", "crm:edit", "crm:delete", "inbox:assign", "team:view", "settings:edit", "ai:manage"] as const)
      expect(can("doctor", p)).toBe(false);
  });
  it("Start não tem IA; só o Alpha passa de uma clínica", () => {
    expect(PLANS.start.ai).toBe(false);
    expect(PLANS.premium).toMatchObject({ ai: true, clinics: 1 });
    expect(PLANS.alpha.clinics).toBe(Infinity);
  });
  it("a equipe usa o CRM, só owner e admin apagam contatos e conversas", () => {
    expect(can("owner", "inbox:delete")).toBe(true);
    expect(can("attendant", "inbox:delete")).toBe(false);
    expect(can("doctor", "inbox:delete")).toBe(false);
    expect(can("attendant", "crm:edit")).toBe(true);
    expect(can("attendant", "crm:delete")).toBe(false);
    expect(can("admin", "crm:delete")).toBe(true);
  });
});
