import Link from "next/link";
import type { Metadata } from "next";
import { login } from "@/core/auth/actions";
import { LinkSession } from "@/core/auth/link-session";
import { AuthLayout } from "@/shared/ui/auth-layout";
import { Field, Form } from "@/shared/ui/form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  return (
    <AuthLayout>
      <div>
        <h1>Entrar</h1>
        <p className="mut" style={{ marginTop: 4 }}>
          Use o e-mail cadastrado pela sua clínica.
        </p>
      </div>
      <LinkSession>
        {erro === "link" && (
          <p role="alert" className="msg err">
            O link expirou ou já foi usado. Peça um novo.
          </p>
        )}
      </LinkSession>
      <Form action={login} submit="Entrar">
        <Field label="E-mail" name="email" type="email" autoComplete="email" placeholder="voce@clinica.com.br" />
        <Field label="Senha" name="password" type="password" autoComplete="current-password" />
      </Form>
      <Link href="/recuperar-senha">Esqueci minha senha</Link>
    </AuthLayout>
  );
}
