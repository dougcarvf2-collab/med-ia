"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/infrastructure/supabase/server";
import type { FormState } from "./actions";
import { verifiedFactors } from "./mfa";
import { getSession } from "./session";

export type EnrollState = { error?: string; factorId?: string; qr?: string; secret?: string; uri?: string } | undefined;

const MAX_DEVICES = 3;
const code = z
  .string()
  .transform((v) => v.replace(/\D/g, ""))
  .pipe(z.string().length(6, "Digite os 6 números que aparecem no aplicativo."));

async function current() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** Só destinos conhecidos: a tela de senha (link de acesso) ou o painel. */
const destination = (form: FormData) => (form.get("next") === "senha" ? "/definir-senha" : "/painel");

/** Começa o cadastro do aplicativo de códigos. Nada muda no login até o primeiro código ser confirmado. */
export async function startMfa(_: EnrollState, _form: FormData): Promise<EnrollState> {
  const { supabase, user } = await current();
  if (verifiedFactors(user).length >= MAX_DEVICES) return { error: "Você já tem 3 aparelhos. Remova um antes." };
  // Tentativas que ficaram pela metade.
  for (const f of user.factors ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "MED.IA",
    friendlyName: `Aparelho de ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
  });
  if (error) {
    console.error("mfa_enroll_failed", error.code);
    return { error: "Não foi possível começar o cadastro. Saia, entre de novo e tente outra vez." };
  }
  // O desenho vem cru dentro do endereço da imagem; um "#" de cor cortaria a imagem no meio.
  const svg = data.totp.qr_code.slice(data.totp.qr_code.indexOf("<"));
  return { factorId: data.id, qr: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`, secret: data.totp.secret, uri: data.totp.uri };
}

export async function confirmMfa(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ factorId: z.string().uuid(), code }).safeParse({ factorId: form.get("factorId"), code: form.get("code") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { supabase } = await current();
  const { error } = await supabase.auth.mfa.challengeAndVerify(parsed.data);
  if (error) return { error: "Código incorreto ou vencido. Digite o que está aparecendo agora." };
  revalidatePath("/", "layout");
  redirect(destination(form));
}

/** Código no login. Com mais de um aparelho, vale o de qualquer um deles. */
export async function verifyMfa(_: FormState, form: FormData): Promise<FormState> {
  const parsed = code.safeParse(form.get("code") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { supabase, user } = await current();
  for (const f of verifiedFactors(user)) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code: parsed.data });
    if (!error) redirect(destination(form));
    if (error.status === 429) return { error: "Muitas tentativas. Espere um minuto e tente de novo." };
  }
  return { error: "Código incorreto ou vencido. Digite o que está aparecendo agora." };
}

export async function removeMfa(_: FormState, form: FormData): Promise<FormState> {
  const id = z.string().uuid().safeParse(form.get("factorId"));
  const s = await getSession();
  if (!s) redirect("/login");
  if (!id.success || s.mfa !== "ok") return { error: "Digite o código do aplicativo antes de remover." };
  const { supabase, user } = await current();
  const factors = verifiedFactors(user);
  if (!factors.some((f) => f.id === id.data)) return { error: "Esse aparelho já foi removido." };
  if (s.mfaRequired && factors.length === 1) return { error: "Cadastre outro aparelho antes de remover este: seu acesso exige o código." };
  const { error } = await supabase.auth.mfa.unenroll({ factorId: id.data });
  if (error) return { error: "Não foi possível remover. Tente de novo." };
  revalidatePath("/seguranca");
  return { ok: "Aparelho removido." };
}
