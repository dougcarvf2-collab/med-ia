"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/infrastructure/supabase/server";
import { siteUrl } from "@/core/site-url";

/** Resultado dos formulários. `link`: endereço para a pessoa copiar e mandar (ex.: convite sem e-mail). */
export type FormState = { error?: string; ok?: string; link?: string } | undefined;

const email = z.string().trim().toLowerCase().email("Digite um e-mail válido.");

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({ email, password: z.string().min(1, "Digite sua senha.") })
    .safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  // Mensagem única: não revela se o e-mail existe.
  if (error) return { error: "E-mail ou senha incorretos." };
  redirect("/painel");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${await siteUrl()}/auth/callback?next=/definir-senha`,
  });
  // Mesma resposta exista ou não a conta.
  return { ok: "Se houver uma conta para esse e-mail, enviamos um link para criar uma nova senha." };
}

const password = z
  .string()
  .min(10, "A senha precisa ter pelo menos 10 caracteres.")
  .max(72, "A senha pode ter no máximo 72 caracteres.");

export async function setPassword(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({ password, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "As senhas não são iguais.", path: ["confirm"] })
    .safeParse({ password: form.get("password"), confirm: form.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "O link expirou. Peça um novo." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "Não foi possível salvar a senha. Tente de novo." };
  redirect("/painel");
}
