import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/core/auth/actions";
import { CodeField } from "@/core/auth/code-field";
import { removeMfa, verifyMfa } from "@/core/auth/mfa-actions";
import { MfaSetup } from "@/core/auth/mfa-setup";
import { getSession } from "@/core/auth/session";
import { AuthLayout, AuthTitle } from "@/shared/ui/auth-layout";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Form } from "@/shared/ui/form";

export const metadata: Metadata = { title: "Segurança do acesso" };

/** Segunda etapa do login: digitar o código, cadastrar o aplicativo (obrigatório para quem administra) ou cuidar dos aparelhos. */
export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const next = (await searchParams).next === "senha" ? "senha" : undefined;
  const leave = (
    <form action={logout}>
      <Button variant="ghost" size="sm" type="submit">
        Sair
      </Button>
    </form>
  );

  if (s.mfa === "verify")
    return (
      <AuthLayout>
        <AuthTitle title="Digite o código">Abra o aplicativo de códigos no seu celular e digite o número do MED.IA.</AuthTitle>
        <Form action={verifyMfa} submit="Entrar" submitClassName="w-full">
          {next && <input type="hidden" name="next" value={next} />}
          <CodeField />
        </Form>
        <p className="text-[13px] text-muted-foreground">
          Trocou ou perdeu o celular? Peça a quem administra a sua clínica, ou à equipe MED.IA, para tirar o código do seu login.
        </p>
        {leave}
      </AuthLayout>
    );

  if (s.mfa === "setup")
    return (
      <AuthLayout>
        <AuthTitle title="Proteja seu acesso">
          Seu acesso administra dados de pacientes. Por isso, além da senha, ele pede um código do seu celular.
        </AuthTitle>
        <MfaSetup label="Cadastrar meu celular" next={next} />
        {leave}
      </AuthLayout>
    );

  return (
    <AuthLayout>
      <AuthTitle title="Segurança do acesso">
        {s.devices.length
          ? "Seu login pede a senha e um código do aplicativo."
          : "Peça também um código do celular ao entrar. Assim, só a senha não abre a sua conta."}
      </AuthTitle>
      {s.devices.length > 0 && (
        <ul className="flex flex-col divide-y rounded-xl border px-4">
          {s.devices.map((d) => (
            <li key={d.id} className="flex flex-col gap-2 py-3">
              <span className="font-medium">{d.name}</span>
              <Form action={removeMfa} submit="Remover aparelho" variant="secondary" size="sm" className="flex flex-col gap-2">
                <input type="hidden" name="factorId" value={d.id} />
              </Form>
            </li>
          ))}
        </ul>
      )}
      {s.devices.length === 1 && (
        <p className="text-[13px] text-muted-foreground">
          Cadastre um segundo aparelho: se perder o primeiro, você continua entrando.
        </p>
      )}
      {s.devices.length < 3 && <MfaSetup label={s.devices.length ? "Cadastrar outro aparelho" : "Cadastrar meu celular"} />}
      <Link href="/painel" className={buttonVariants({ variant: "ghost", size: "sm", className: "self-start" })}>
        Voltar
      </Link>
    </AuthLayout>
  );
}
