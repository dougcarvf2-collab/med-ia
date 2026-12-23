import Link from "next/link";
import type { Metadata } from "next";
import { login } from "@/core/auth/actions";
import { LinkSession } from "@/core/auth/link-session";
import { Alert } from "@/shared/ui/alert";
import { AuthLayout, AuthTitle } from "@/shared/ui/auth-layout";
import { Field, Form } from "@/shared/ui/form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  return (
    <AuthLayout>
      <AuthTitle title="Entrar">Use o e-mail cadastrado pela sua clínica.</AuthTitle>
      <LinkSession>
        {erro === "link" && (
          <Alert role="alert" tone="err">
            O link expirou ou já foi usado. Peça um novo.
          </Alert>
        )}
      </LinkSession>
      <Form action={login} submit="Entrar" submitClassName="w-full">
        <Field label="E-mail" name="email" type="email" autoComplete="email" placeholder="voce@clinica.com.br" />
        <Field label="Senha" name="password" type="password" autoComplete="current-password" />
      </Form>
      <Link href="/recuperar-senha" className="w-fit text-[13px] font-medium text-primary hover:underline">
        Esqueci minha senha
      </Link>
    </AuthLayout>
  );
}
