import Link from "next/link";
import type { Metadata } from "next";
import { requestPasswordReset } from "@/core/auth/actions";
import { Field, Form } from "@/shared/ui/form";

export const metadata: Metadata = { title: "Recuperar acesso" };

export default function RecoverPage() {
  return (
    <div className="auth">
      <div className="card stack">
        <div className="logo">MED.IA</div>
        <div>
          <h1>Recuperar acesso</h1>
          <p className="mut" style={{ margin: "4px 0 0" }}>
            Informe seu e-mail e enviaremos um link para criar uma nova senha.
          </p>
        </div>
        <Form action={requestPasswordReset} submit="Enviar link">
          <Field label="E-mail" name="email" type="email" autoComplete="email" />
        </Form>
        <Link href="/login">Voltar ao login</Link>
      </div>
    </div>
  );
}
