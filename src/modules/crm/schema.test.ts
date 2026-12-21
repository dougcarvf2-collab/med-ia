import { describe, expect, it } from "vitest";
import { formatPhone, listFilters, normalizePhone, readContactForm, searchTerm } from "./schema";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  Object.entries(o).forEach(([k, v]) => f.set(k, v));
  return f;
};

describe("telefone", () => {
  it("normaliza formatos comuns para 55 + DDD + número", () => {
    expect(normalizePhone("(11) 99999-0000")).toBe("5511999990000");
    expect(normalizePhone("+55 11 99999-0000")).toBe("5511999990000");
    expect(normalizePhone("011 3333-4444")).toBe("551133334444");
    expect(normalizePhone("21 3333-4444")).toBe("552133334444");
  });
  it("recusa número sem DDD, curto ou celular sem o 9", () => {
    expect(normalizePhone("99999-0000")).toBeNull();
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("(11) 89999-0000")).toBeNull();
    expect(normalizePhone("(10) 99999-0000")).toBeNull();
  });
  it("formata para exibir", () => {
    expect(formatPhone("5511999990000")).toBe("(11) 99999-0000");
    expect(formatPhone("551133334444")).toBe("(11) 3333-4444");
  });
});

describe("formulário de contato", () => {
  it("aceita contato válido e limpa campos vazios", () => {
    const r = readContactForm(form({ name: " Maria ", phone: "(11) 99999-0000", email: "", notes: "" }));
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data).toMatchObject({ name: "Maria", phone: "5511999990000", email: null, notes: null, status: "novo" });
    }
  });
  it("acusa nome vazio, telefone e e-mail inválidos", () => {
    expect(readContactForm(form({ name: "", phone: "11999990000" })).success).toBe(false);
    expect(readContactForm(form({ name: "Ana", phone: "999" })).success).toBe(false);
    expect(readContactForm(form({ name: "Ana", phone: "11999990000", email: "ana@" })).success).toBe(false);
  });
  it("recusa situação desconhecida", () => {
    expect(readContactForm(form({ name: "Ana", phone: "11999990000", status: "vip" })).success).toBe(false);
  });
});

describe("filtros da lista", () => {
  it("valores inválidos caem no padrão em vez de quebrar a página", () => {
    expect(listFilters.parse({ q: "ana", status: "xx", tag: "nao-uuid", page: "-3" })).toEqual({
      q: "ana",
      status: undefined,
      tag: undefined,
      page: 1,
    });
  });
  it("remove caracteres que mudariam o filtro da busca", () => {
    expect(searchTerm("ana%,or(id.eq.1)")).toBe("ana or id eq 1");
  });
});
