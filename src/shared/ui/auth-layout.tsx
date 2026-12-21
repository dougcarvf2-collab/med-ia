import { Icon } from "./icons";

/** Telas de acesso: painel da marca à esquerda (some no celular) e o formulário à direita. */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-brand" aria-hidden="true">
        <div className="logo">
          <i>M</i>MED.IA
        </div>
        <div>
          <h2>Atendimento, contatos e agenda da clínica em um só lugar.</h2>
          <ul>
            <li>
              <Icon name="chat" /> WhatsApp oficial com a equipe toda
            </li>
            <li>
              <Icon name="users" /> Contatos com etiquetas e histórico
            </li>
            <li>
              <Icon name="shield" /> Dados de cada clínica isolados e protegidos
            </li>
          </ul>
        </div>
        <p className="small" style={{ opacity: 0.8 }}>
          Assuntos administrativos apenas. O MED.IA não é prontuário.
        </p>
      </aside>
      <div className="auth-form">
        <div>
          <div className="logo">
            <i>M</i>MED.IA
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
