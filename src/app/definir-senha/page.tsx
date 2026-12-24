import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { setPassword } from "@/core/auth/actions";
import { getSession } from "@/core/auth/session";
import { AuthLayout, AuthTitle } from "@/shared/ui/auth-layout";
import { Field, Form } from "@/shared/ui/form";

export const metadata: Metadata = { title: "Criar senha" };

export default async function SetPasswordPage() {
  // Chega aqui pelo link de convite ou de recuperação, já com sessão.
  const s = await getSession();
  if (!s) redirect("/login?erro=link");
  if (s.mfa === "verify") redirect("/seguranca?next=senha");
  return (
    <AuthLayout>
      <AuthTitle title="Criar senha">Use pelo menos 10 caracteres.</AuthTitle>
      <Form action={setPassword} submit="Salvar senha" submitClassName="w-full">
        <Field label="Nova senha" name="password" type="password" autoComplete="new-password" />
        <Field label="Repita a senha" name="confirm" type="password" autoComplete="new-password" />
      </Form>
    </AuthLayout>
  );
}
