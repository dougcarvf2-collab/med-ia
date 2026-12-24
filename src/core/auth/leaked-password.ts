import "server-only";
import { createHash } from "node:crypto";

/**
 * A senha está em algum vazamento conhecido? Consulta o Have I Been Pwned mandando só os 5 primeiros
 * caracteres do código da senha: nem a senha nem o código inteiro saem daqui.
 * Sem resposta em 3 segundos, deixa passar: o serviço fora do ar não pode impedir ninguém de entrar.
 */
export async function isLeakedPassword(password: string): Promise<boolean> {
  const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      headers: { "Add-Padding": "true" },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(String(res.status));
    // Linhas "RESTO:VEZES"; as de enchimento vêm com 0.
    return (await res.text()).split("\n").some((l) => {
      const [suffix, times] = l.trim().split(":");
      return suffix === hash.slice(5) && Number(times) > 0;
    });
  } catch (e) {
    console.error("leaked_password_check_failed", (e as Error).name);
    return false;
  }
}
