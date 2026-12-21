import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = { inviteUserByEmail: vi.fn(), generateLink: vi.fn(), listUsers: vi.fn() };
vi.mock("server-only", () => ({}));
vi.mock("@/infrastructure/supabase/admin", () => ({ createAdminClient: () => ({ auth: { admin: auth } }) }));
import { inviteMessage, inviteOrLink, recoveryLink } from "./invite";

const linkOk = (id: string, link: string) => ({
  data: { user: { id }, properties: { action_link: link } },
  error: null,
});
const exists = {
  data: { user: null, properties: null },
  error: { code: "email_exists", message: "already been registered" },
};

beforeEach(() => Object.values(auth).forEach((f) => f.mockReset()));
afterEach(() => vi.unstubAllEnvs());

describe("convite sem SMTP próprio (padrão)", () => {
  it("não tenta e-mail e devolve o link de convite", async () => {
    auth.generateLink.mockResolvedValue(linkOk("u1", "https://sb/verify?t=1"));
    const r = await inviteOrLink("a@b.com", "Ana", "https://x/cb");
    expect(r).toEqual({ ok: true, userId: "u1", mode: "link", link: "https://sb/verify?t=1" });
    expect(auth.inviteUserByEmail).not.toHaveBeenCalled();
    expect(auth.generateLink).toHaveBeenCalledWith({
      type: "invite",
      email: "a@b.com",
      options: { data: { full_name: "Ana" }, redirectTo: "https://x/cb" },
    });
    if (r.ok) expect(inviteMessage(r, "a@b.com", "Pessoa adicionada.")).toMatch(/Mande este link/);
  });
  it("conta que já entrou é reaproveitada sem link", async () => {
    auth.generateLink.mockResolvedValueOnce(exists);
    auth.listUsers.mockResolvedValue({
      data: { users: [{ id: "u3", email: "A@B.com", last_sign_in_at: "2026-12-01T00:00:00Z" }] },
      error: null,
    });
    expect(await inviteOrLink("a@b.com", "Ana", "https://x/cb")).toEqual({ ok: true, userId: "u3", mode: "existing" });
    expect(auth.generateLink).toHaveBeenCalledTimes(1);
  });
  it("conta convidada que nunca entrou recebe link para criar a senha", async () => {
    auth.generateLink.mockResolvedValueOnce(exists).mockResolvedValueOnce(linkOk("u4", "https://sb/verify?t=rec"));
    auth.listUsers.mockResolvedValue({
      data: { users: [{ id: "u4", email: "a@b.com", last_sign_in_at: null }] },
      error: null,
    });
    expect(await inviteOrLink("a@b.com", "Ana", "https://x/cb")).toEqual({
      ok: true,
      userId: "u4",
      mode: "link",
      link: "https://sb/verify?t=rec",
    });
    expect(auth.generateLink).toHaveBeenLastCalledWith({
      type: "recovery",
      email: "a@b.com",
      options: { redirectTo: "https://x/cb" },
    });
  });
  it("tudo falhando: erro claro", async () => {
    auth.generateLink.mockResolvedValue({ data: { user: null, properties: null }, error: { code: "x" } });
    expect(await inviteOrLink("a@b.com", "Ana", "https://x/cb")).toMatchObject({ ok: false });
  });
});

describe("convite com SMTP próprio (AUTH_EMAIL_ENABLED=true)", () => {
  beforeEach(() => vi.stubEnv("AUTH_EMAIL_ENABLED", "true"));
  it("e-mail enviado", async () => {
    auth.inviteUserByEmail.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    expect(await inviteOrLink("a@b.com", "Ana", "https://x/cb")).toEqual({ ok: true, userId: "u1", mode: "email" });
    expect(auth.generateLink).not.toHaveBeenCalled();
  });
  it("falha no envio: cai para o link", async () => {
    auth.inviteUserByEmail.mockResolvedValue({
      data: { user: null },
      error: { code: "over_email_send_rate_limit", message: "email rate limit exceeded" },
    });
    auth.generateLink.mockResolvedValue(linkOk("u2", "https://sb/verify?t=2"));
    expect(await inviteOrLink("a@b.com", "Ana", "https://x/cb")).toMatchObject({
      mode: "link",
      link: "https://sb/verify?t=2",
    });
  });
});

describe("link de acesso", () => {
  it("gera link de recuperação sem enviar e-mail", async () => {
    auth.generateLink.mockResolvedValue(linkOk("u1", "https://sb/verify?t=r"));
    expect(await recoveryLink("a@b.com", "https://x/cb")).toBe("https://sb/verify?t=r");
  });
  it("falha devolve null", async () => {
    auth.generateLink.mockResolvedValue({ data: { properties: null }, error: { code: "user_not_found" } });
    expect(await recoveryLink("a@b.com", "https://x/cb")).toBeNull();
  });
});
