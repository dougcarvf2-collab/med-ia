import { logout } from "@/core/auth/actions";

export default function NoAccessPage() {
  return (
    <div className="auth">
      <div className="card stack">
        <h1>Sem acesso</h1>
        <p className="mut" style={{ margin: 0 }}>
          Sua conta não está ligada a nenhuma clínica ativa. Fale com quem administra o MED.IA na sua clínica.
        </p>
        <form action={logout}>
          <button className="btn" type="submit">
            Sair
          </button>
        </form>
      </div>
    </div>
  );
}
