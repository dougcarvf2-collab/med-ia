"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/infrastructure/supabase/server";
import { CLINIC_COOKIE } from "@/core/organizations/clinic";
import { siteUrl } from "@/core/site-url";
import { isLeakedPassword } from "./leaked-password";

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
  (await cookies()).delete(CLINIC_COOKIE);
  redirect("/login");
}

export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${await siteUrl()}/auth/callback?next=/definir-senha`,
  });
  // O Supabase responde igual para e-mail com e sem conta; um erro aqui é falha de envio (ex.: limite).
  if (error) {
    console.error("password_reset_failed", (error as { code?: string }).code ?? error.status);
    return {
      error:
        "Não conseguimos enviar o e-mail agora. Peça ao administrador da sua clínica um link de acesso " +
        "(Equipe › Gerar link de acesso) ou tente de novo mais tarde.",
    };
  }
  return {
    ok:
      "Se houver uma conta para esse e-mail, enviamos um link para criar uma nova senha. " +
      "Não chegou em alguns minutos? Veja o spam ou peça ao administrador da clínica um link de acesso.",
  };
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

  if (await isLeakedPassword(parsed.data.password)) {
    return { error: "Essa senha aparece em vazamentos conhecidos na internet. Escolha outra, que você não use em mais nenhum lugar." };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  // Quem tem o aplicativo de códigos só troca a senha depois de digitar o código.
  if (error?.code === "insufficient_aal") redirect("/seguranca?next=senha");
  if (error) return { error: "Não foi possível salvar a senha. Tente de novo." };
  redirect("/painel");
}
