import Link from "next/link";
import type { Metadata } from "next";
import { requestPasswordReset } from "@/core/auth/actions";
import { AuthLayout } from "@/shared/ui/auth-layout";
import { Field, Form } from "@/shared/ui/form";

export const metadata: Metadata = { title: "Recuperar acesso" };

export default function RecoverPage() {
  return (
    <AuthLayout>
      <div>
        <h1>Recuperar acesso</h1>
        <p className="mut" style={{ marginTop: 4 }}>
          Informe seu e-mail e enviaremos um link para criar uma nova senha.
        </p>
      </div>
      <Form action={requestPasswordReset} submit="Enviar link">
        <Field label="E-mail" name="email" type="email" autoComplete="email" />
      </Form>
      <Link href="/login">Voltar ao login</Link>
    </AuthLayout>
  );
}
