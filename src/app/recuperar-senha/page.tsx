import Link from "next/link";
import type { Metadata } from "next";
import { requestPasswordReset } from "@/core/auth/actions";
import { AuthLayout, AuthTitle } from "@/shared/ui/auth-layout";
import { Field, Form } from "@/shared/ui/form";

export const metadata: Metadata = { title: "Recuperar acesso" };

export default function RecoverPage() {
  return (
    <AuthLayout>
      <AuthTitle title="Recuperar acesso">Informe seu e-mail e enviaremos um link para criar uma nova senha.</AuthTitle>
      <Form action={requestPasswordReset} submit="Enviar link" submitClassName="w-full">
        <Field label="E-mail" name="email" type="email" autoComplete="email" />
      </Form>
      <Link href="/login" className="w-fit text-[13px] font-medium text-primary hover:underline">
        Voltar ao login
      </Link>
    </AuthLayout>
  );
}
