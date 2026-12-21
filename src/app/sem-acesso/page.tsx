import { logout } from "@/core/auth/actions";
import { AuthLayout } from "@/shared/ui/auth-layout";

export default function NoAccessPage() {
  return (
    <AuthLayout>
      <div>
        <h1>Sem acesso</h1>
        <p className="mut" style={{ marginTop: 4 }}>
          Sua conta não está ligada a nenhuma clínica ativa. Fale com quem administra o MED.IA na sua clínica.
        </p>
      </div>
      <form action={logout}>
        <button className="btn" type="submit">
          Sair
        </button>
      </form>
    </AuthLayout>
  );
}
