import "server-only";
import type { User } from "@supabase/supabase-js";
import type { createClient } from "@/infrastructure/supabase/server";

/** Segunda etapa do login: "verify" falta digitar o código; "setup" a pessoa é obrigada a cadastrar o aplicativo. */
export type MfaState = "ok" | "verify" | "setup";

export const verifiedFactors = (user: User) => (user.factors ?? []).filter((f) => f.status === "verified");

/** Ajuste do admin master em Administração. Desligado, o código fica opcional para todos. */
export async function isMfaRequired(supabase: Awaited<ReturnType<typeof createClient>>): Promise<boolean> {
  const { data, error } = await supabase.from("platform_settings").select("mfa_required").maybeSingle();
  if (error) console.error("platform_settings_read_failed", error.code);
  return data?.mfa_required ?? false;
}

/** `user` vem de getUser, que já conferiu o token com o servidor: por isso o nível escrito nele é confiável. */
export async function mfaState(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: User,
  required: boolean,
): Promise<MfaState> {
  if (!verifiedFactors(user).length) return required ? "setup" : "ok";
  const { data } = await supabase.auth.getSession();
  return tokenLevel(data.session?.access_token) === "aal2" ? "ok" : "verify";
}

function tokenLevel(token: string | undefined): string | null {
  try {
    return JSON.parse(Buffer.from(token!.split(".")[1], "base64url").toString()).aal ?? null;
  } catch {
    return null;
  }
}
