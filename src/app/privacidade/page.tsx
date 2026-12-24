import type { Metadata } from "next";
import Link from "next/link";
import { WAIT_DAYS, privacyContact } from "@/core/privacy/schema";
import { Logo } from "@/shared/ui/logo";

export const metadata: Metadata = {
  title: "Privacidade",
  description: "Quais dados o MED.IA guarda para as clínicas, por quê, por quanto tempo e como pedir cópia ou exclusão.",
};
// Os dados do encarregado vêm da configuração do site e podem mudar sem publicar de novo.
export const dynamic = "force-dynamic";

const LINK = "font-medium text-primary underline underline-offset-2";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

const List = ({ children }: { children: React.ReactNode }) => <ul className="flex list-disc flex-col gap-2 pl-5">{children}</ul>;

export default function PrivacyPage() {
  const { company, officer, email } = privacyContact();
  return (
    <div className="min-h-dvh bg-card">
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-9 px-5 py-10 text-[15px] leading-7 sm:py-14">
        <Link href="/" aria-label="Página inicial do MED.IA" className="self-start">
          <Logo />
        </Link>
        <header className="flex flex-col gap-3">
          <h1 className="font-display text-3xl leading-10 font-semibold tracking-tight sm:text-4xl">Privacidade</h1>
          <p className="text-muted-foreground">Atualizada em 24/12/2026</p>
          <p>
            O MED.IA é o sistema que clínicas usam para atender pelo WhatsApp, organizar contatos e marcar horários. A
            clínica decide para que usa os seus dados (é a controladora, na Lei Geral de Proteção de Dados). O MED.IA guarda e
            processa esses dados em nome dela (é o operador).
          </p>
        </header>

        <Section title="Se você é paciente">
          <p>
            Fale primeiro com a sua clínica. Ela pode corrigir seus dados, entregar uma cópia, parar os envios e excluir o
            seu contato do MED.IA. Você também pode responder <b>SAIR</b> a qualquer mensagem automática ou de campanha.
          </p>
          <p>
            A exclusão é marcada e acontece depois de {WAIT_DAYS} dias, prazo para desfazer um engano. Depois disso, resta só
            um código que não mostra seu nome nem seu número. Ele serve para o sistema não cadastrar você de novo sem querer.
            A conversa que está no celular da clínica e o seu prontuário não ficam no MED.IA: peça direto a ela.
          </p>
        </Section>

        <Section title="Quais dados ficam no MED.IA">
          <List>
            <li>
              <b>De quem fala com a clínica:</b> nome, telefone, e-mail (se informado), etiquetas, mensagens de texto, horários
              marcados e anotações administrativas. A agenda e as etiquetas do WhatsApp da clínica também são lidas.
            </li>
            <li>
              <b>Da equipe da clínica:</b> nome, e-mail, papel e registro de ações administrativas.
            </li>
          </List>
          <p>
            O sistema é administrativo e não é prontuário. Mesmo assim, uma conversa com a clínica pode citar assuntos de
            saúde, que a lei trata como dados sensíveis. Por isso o acesso é limitado.
          </p>
        </Section>

        <Section title="Para que são usados">
          <List>
            <li>Responder às mensagens e organizar o atendimento.</li>
            <li>Marcar, lembrar e remarcar horários.</li>
            <li>Enviar comunicados da clínica a quem não pediu para sair.</li>
            <li>Manter o sistema seguro e investigar falhas.</li>
          </List>
          <p>O MED.IA não vende dados e não usa as conversas de uma clínica para outra.</p>
        </Section>

        <Section title="Quem tem acesso">
          <List>
            <li>
              <b>A equipe da clínica,</b> conforme o papel de cada pessoa. Quem administra uma rede vê as clínicas da própria
              conta.
            </li>
            <li>
              <b>A administração do MED.IA,</b> para suporte. Cada entrada exige um motivo, dura até 8 horas e fica visível para
              a clínica.
            </li>
            <li>
              <b>Empresas que fazem o sistema funcionar:</b> Supabase (banco de dados, em São Paulo), Vercel (site e conexão com
              o WhatsApp, nos Estados Unidos) e WhatsApp, da Meta (entrega das mensagens).
            </li>
            <li>
              <b>Anthropic (inteligência artificial, nos Estados Unidos),</b> só se a clínica ligar o assistente virtual. Nesse
              caso, ela recebe a conversa para escrever a resposta.
            </li>
          </List>
          <p>Como parte do processamento acontece fora do Brasil, há transferência internacional de dados.</p>
        </Section>

        <Section title="Por quanto tempo">
          <p>
            Cada clínica escolhe o prazo das mensagens: 6 meses, 1, 2 ou 5 anos, ou sem prazo definido. Contatos e horários
            ficam até a clínica excluir. Registros de ações administrativas são mantidos por segurança.
          </p>
        </Section>

        <Section title="Como protegemos">
          <List>
            <li>Os dados de cada clínica são separados no próprio banco de dados.</li>
            <li>
              Os responsáveis pela clínica e a administração do MED.IA entram com senha e um código do celular.
            </li>
            <li>A conexão com o site e a sessão do WhatsApp são criptografadas.</li>
            <li>Cópias e exclusões de contatos ficam registradas.</li>
          </List>
        </Section>

        <Section title="Cookies">
          <p>
            Usamos só os cookies do login e da clínica aberta. Não há cookies de propaganda nem de análise de navegação.
          </p>
        </Section>

        <Section title="Seus direitos e contato">
          <p>
            A lei garante confirmar se há tratamento, acessar, corrigir, pedir a exclusão, saber com quem os dados foram
            compartilhados e retirar o consentimento. Se a resposta não resolver, você pode reclamar à{" "}
            <a className={LINK} href="https://www.gov.br/anpd/pt-br" target="_blank" rel="noopener noreferrer">
              Autoridade Nacional de Proteção de Dados
            </a>
            .
          </p>
          {email ? (
            <p>
              {company && <>O MED.IA é operado por {company}. </>}
              {officer ? <>Encarregado de dados: {officer}, </> : <>Pedidos sobre privacidade: </>}
              <a className={LINK} href={`mailto:${email}`}>
                {email}
              </a>
              .
            </p>
          ) : (
            <p>Para qualquer pedido, procure a clínica que atende você: ela aciona a equipe do MED.IA quando for preciso.</p>
          )}
        </Section>
      </main>
    </div>
  );
}
