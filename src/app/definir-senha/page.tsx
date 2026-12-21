import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { setPassword } from "@/core/auth/actions";
import { getSession } from "@/core/auth/session";
import { AuthLayout } from "@/shared/ui/auth-layout";
import { Field, Form } from "@/shared/ui/form";

export const metadata: Metadata = { title: "Criar senha" };

export default async function SetPasswordPage() {
  // Chega aqui pelo link de convite ou de recuperação, já com sessão.
  if (!(await getSession())) redirect("/login?erro=link");
  return (
    <AuthLayout>
      <div>
        <h1>Criar senha</h1>
        <p className="mut" style={{ marginTop: 4 }}>
          Use pelo menos 10 caracteres.
        </p>
      </div>
      <Form action={setPassword} submit="Salvar senha">
        <Field label="Nova senha" name="password" type="password" autoComplete="new-password" />
        <Field label="Repita a senha" name="confirm" type="password" autoComplete="new-password" />
      </Form>
    </AuthLayout>
  );
}
