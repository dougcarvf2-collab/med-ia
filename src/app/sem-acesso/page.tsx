import { logout } from "@/core/auth/actions";
import { AuthLayout, AuthTitle } from "@/shared/ui/auth-layout";
import { Button } from "@/shared/ui/button";

export default function NoAccessPage() {
  return (
    <AuthLayout>
      <AuthTitle title="Sem acesso">
        Sua conta não está ligada a nenhuma clínica ativa. Fale com quem administra o MED.IA na sua clínica.
      </AuthTitle>
      <form action={logout}>
        <Button variant="outline" type="submit">
          Sair
        </Button>
      </form>
    </AuthLayout>
  );
}
