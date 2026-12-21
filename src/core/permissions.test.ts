import { describe, expect, it } from "vitest";
import { assignableRoles, can } from "./permissions";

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
  it("ninguém atribui o papel owner pela equipe", () => {
    expect(assignableRoles("owner")).not.toContain("owner");
    expect(assignableRoles("admin")).toEqual(["attendant"]);
    expect(assignableRoles("attendant")).toEqual([]);
  });
  it("toda a equipe usa o CRM, só owner e admin apagam contatos", () => {
    expect(can("attendant", "crm:edit")).toBe(true);
    expect(can("attendant", "crm:delete")).toBe(false);
    expect(can("admin", "crm:delete")).toBe(true);
  });
});
