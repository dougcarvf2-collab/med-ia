import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = { inviteUserByEmail: vi.fn(), generateLink: vi.fn(), listUsers: vi.fn() };
vi.mock("server-only", () => ({}));
vi.mock("@/infrastructure/supabase/admin", () => ({ createAdminClient: () => ({ auth: { admin: auth } }) }));
import { inviteMessage, inviteOrLink } from "./invite";

beforeEach(() => Object.values(auth).forEach((f) => f.mockReset()));

describe("convite", () => {
  it("e-mail enviado", async () => {
    auth.inviteUserByEmail.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    expect(await inviteOrLink("a@b.com", "Ana", "https://x/cb")).toEqual({ ok: true, userId: "u1", mode: "email" });
    expect(auth.generateLink).not.toHaveBeenCalled();
  });
  it("limite de e-mails do Supabase: gera link para mandar por outro meio", async () => {
    auth.inviteUserByEmail.mockResolvedValue({
      data: { user: null },
      error: { code: "over_email_send_rate_limit", message: "email rate limit exceeded" },
    });
    auth.generateLink.mockResolvedValue({
      data: { user: { id: "u2" }, properties: { action_link: "https://sb/verify?token=t" } },
      error: null,
    });
    const r = await inviteOrLink("a@b.com", "Ana", "https://x/cb");
    expect(r).toEqual({ ok: true, userId: "u2", mode: "link", link: "https://sb/verify?token=t" });
    expect(auth.generateLink).toHaveBeenCalledWith({
      type: "invite",
      email: "a@b.com",
      options: { data: { full_name: "Ana" }, redirectTo: "https://x/cb" },
    });
    if (r.ok) expect(inviteMessage(r, "a@b.com", "Pessoa adicionada.")).toMatch(/Mande este link/);
  });
  it("pessoa que já tem conta é reaproveitada", async () => {
    auth.inviteUserByEmail.mockResolvedValue({
      data: { user: null },
      error: { code: "email_exists", message: "already been registered" },
    });
    auth.listUsers.mockResolvedValue({ data: { users: [{ id: "u3", email: "A@B.com" }] }, error: null });
    expect(await inviteOrLink("a@b.com", "Ana", "https://x/cb")).toEqual({ ok: true, userId: "u3", mode: "existing" });
  });
  it("tudo falhando: erro claro", async () => {
    auth.inviteUserByEmail.mockResolvedValue({
      data: { user: null },
      error: { code: "unexpected_failure", message: "x" },
    });
    auth.generateLink.mockResolvedValue({ data: { user: null, properties: null }, error: { code: "x" } });
    expect(await inviteOrLink("a@b.com", "Ana", "https://x/cb")).toMatchObject({ ok: false });
  });
});
