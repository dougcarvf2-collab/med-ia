import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { isLeakedPassword } from "./leaked-password";

// SHA-1 de "password": 5BAA6 1E4C9B93F3F0682250B6CF8331B7EE68FD8
const LINE = "1E4C9B93F3F0682250B6CF8331B7EE68FD8";
const reply = (body: string, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
afterEach(() => vi.unstubAllGlobals());

it("reconhece senha vazada e só manda 5 caracteres do código", async () => {
  reply(`0000000000000000000000000000000000A:3\r\n${LINE}:52256179\r\n`);
  expect(await isLeakedPassword("password")).toBe(true);
  expect(vi.mocked(fetch).mock.calls[0][0]).toBe("https://api.pwnedpasswords.com/range/5BAA6");
});

it("aceita senha fora da lista e linha de enchimento", async () => {
  reply(`${LINE}:0`);
  expect(await isLeakedPassword("password")).toBe(false);
});

it("serviço fora do ar não impede a troca", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  reply("", 503);
  expect(await isLeakedPassword("password")).toBe(false);
});
