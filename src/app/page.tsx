import Link from "next/link";
import type { Metadata } from "next";
import { LinkSession } from "@/core/auth/link-session";
import { createClient } from "@/infrastructure/supabase/server";
import { Icon, type IconName } from "@/shared/ui/icons";

export const metadata: Metadata = {
  title: { absolute: "MED.IA · Atendimento, contatos e agenda para clínicas" },
  description:
    "WhatsApp oficial com toda a equipe, CRM de relacionamento e organização do atendimento administrativo da clínica.",
};

const FEATURES: { icon: IconName; title: string; text: string; soon?: boolean }[] = [
  {
    icon: "chat",
    title: "Atendimento no WhatsApp oficial",
    text: "Todas as conversas da clínica em uma caixa só, com responsável, pendentes e histórico. Sem celular passando de mão em mão.",
  },
  {
    icon: "users",
    title: "Contatos com histórico",
    text: "Cada pessoa com situação, origem, etiquetas e anotações administrativas. Ninguém fica sem retorno.",
  },
  {
    icon: "team",
    title: "Equipe com permissões",
    text: "Responsável, administradores e atendentes, cada um vendo e fazendo só o que precisa.",
  },
  {
    icon: "cal",
    title: "Agenda e confirmações",
    text: "Horários marcados a partir da conversa e lembretes de confirmação.",
    soon: true,
  },
  {
    icon: "zap",
    title: "Automações prontas",
    text: "Modelos de mensagem para fora do horário, confirmação e retorno, só ligar e usar.",
    soon: true,
  },
  {
    icon: "inbox",
    title: "SDR IA administrativo",
    text: "Responde dúvidas de horário, endereço e convênio e passa para a equipe. Nunca trata de assunto clínico.",
    soon: true,
  },
];

const STEPS = [
  { title: "Criamos a conta da clínica", text: "A equipe MED.IA cadastra a clínica e convida o responsável." },
  { title: "Conecte o WhatsApp oficial", text: "O número da clínica passa a chegar direto na caixa de atendimento." },
  {
    title: "Convide a equipe e atenda",
    text: "Secretárias e médicos atendem, acompanham contatos e não perdem conversa.",
  },
];

/** Telefone de contato comercial (só dígitos, com DDI). Opcional: sem ele, a página mostra só "Entrar". */
function contactHref() {
  const phone = (process.env.NEXT_PUBLIC_CONTACT_WHATSAPP ?? "").replace(/\D/g, "");
  if (phone.length < 10) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent("Olá! Quero conhecer o MED.IA para a minha clínica.")}`;
}

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const contact = contactHref();
  const enter = user ? { href: "/painel", label: "Ir para o painel" } : { href: "/login", label: "Entrar" };

  return (
    <div className="lp">
      <header className="lp-top">
        <div className="lp-wrap lp-top-in">
          <Link href="/" className="logo" style={{ color: "inherit", textDecoration: "none" }}>
            <i>M</i>MED.IA
          </Link>
          <nav aria-label="Seções" className="lp-nav">
            <a href="#recursos">Recursos</a>
            <a href="#como-funciona">Como funciona</a>
            <a href="#planos">Planos</a>
          </nav>
          <Link className="btn primary" href={enter.href}>
            {enter.label}
          </Link>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-wrap lp-hero-in">
            <div className="lp-hero-text">
              <LinkSession />
              <span className="badge br">Para médicos e clínicas</span>
              <h1>Atendimento, contatos e agenda da clínica em um só lugar.</h1>
              <p className="lp-lead">
                O MED.IA organiza o WhatsApp da clínica, guarda o histórico de cada contato e deixa a equipe toda
                trabalhando junto, sem perder conversa.
              </p>
              <div className="row">
                {contact && (
                  <a className="btn primary lp-cta" href={contact} target="_blank" rel="noopener noreferrer">
                    <Icon name="wa" /> Quero conhecer
                  </a>
                )}
                <Link className={contact ? "btn lp-cta" : "btn primary lp-cta"} href={enter.href}>
                  {enter.label}
                </Link>
              </div>
            </div>

            <div className="lp-mock" aria-hidden="true">
              <div className="lp-mock-h">
                <span className="lp-dot" />
                <b>Atendimento</b>
                <span className="badge br plain">Pendentes · 3</span>
              </div>
              {[
                ["MC", "Mariana Costa", "Pode ser na terça de manhã?", "2 min", true],
                ["RL", "Roberto Lima", "Qual o endereço da clínica?", "9 min", false],
                ["JF", "Juliana Ferreira", "Preciso remarcar minha consulta", "24 min", false],
              ].map(([ini, name, last, time, sel]) => (
                <div key={name as string} className={sel ? "lp-conv sel" : "lp-conv"}>
                  <span className="av sm">{ini}</span>
                  <div className="grow">
                    <div className="row" style={{ gap: 8 }}>
                      <b className="grow">{name}</b>
                      <span className="small mut">{time}</span>
                    </div>
                    <div className="small mut ell">{last}</div>
                  </div>
                </div>
              ))}
              <div className="lp-bubbles">
                <div className="lp-b in">Olá! Gostaria de marcar uma primeira consulta.</div>
                <div className="lp-b out">Claro, Mariana! Você prefere manhã ou tarde?</div>
                <div className="lp-b in">Pode ser na terça de manhã?</div>
              </div>
            </div>
          </div>
        </section>

        <section id="recursos" className="lp-sec">
          <div className="lp-wrap">
            <div className="lp-sec-h">
              <h2>O que o MED.IA resolve</h2>
              <p className="mut">
                Conversas espalhadas, contatos sem retorno e nenhum histórico centralizado. Tudo isso vira um fluxo só.
              </p>
            </div>
            <div className="lp-grid">
              {FEATURES.map((f) => (
                <article key={f.title} className="card lp-feat">
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <span className="lp-ic">
                      <Icon name={f.icon} size={20} />
                    </span>
                    {f.soon && <span className="badge plain">Em breve</span>}
                  </div>
                  <h3>{f.title}</h3>
                  <p className="mut">{f.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="como-funciona" className="lp-sec lp-alt">
          <div className="lp-wrap">
            <div className="lp-sec-h">
              <h2>Como funciona</h2>
              <p className="mut">
                Sem instalação. A clínica começa a usar pelo navegador, no computador ou no celular.
              </p>
            </div>
            <ol className="lp-steps">
              {STEPS.map((s, i) => (
                <li key={s.title} className="card">
                  <span className="lp-n mono">{i + 1}</span>
                  <h3>{s.title}</h3>
                  <p className="mut">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="lp-sec">
          <div className="lp-wrap lp-trust">
            <span className="lp-ic lg">
              <Icon name="shield" size={26} />
            </span>
            <div className="stack" style={{ gap: 8 }}>
              <h2>Dados protegidos e uso responsável</h2>
              <ul className="lp-list">
                <li>
                  <Icon name="check" /> Os dados de cada clínica ficam isolados e só a equipe dela tem acesso.
                </li>
                <li>
                  <Icon name="check" /> Cada pessoa da equipe tem um papel, com permissões controladas no servidor.
                </li>
                <li>
                  <Icon name="check" /> O MED.IA cuida do relacionamento e do atendimento administrativo. Não é
                  prontuário e não faz diagnóstico nem orientação clínica.
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section id="planos" className="lp-sec lp-alt">
          <div className="lp-wrap">
            <div className="lp-sec-h">
              <h2>Planos</h2>
              <p className="mut">Valores sob consulta, de acordo com o tamanho da clínica.</p>
            </div>
            <div className="lp-plans">
              <article className="card lp-plan">
                <h3>Start</h3>
                <p className="mut">Para o consultório que está organizando o atendimento.</p>
                <ul className="lp-list">
                  <li>
                    <Icon name="check" /> Até 2 usuários
                  </li>
                  <li>
                    <Icon name="check" /> Atendimento no WhatsApp oficial
                  </li>
                  <li>
                    <Icon name="check" /> Contatos, etiquetas e histórico
                  </li>
                </ul>
              </article>
              <article className="card lp-plan feat">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <h3>Professional</h3>
                  <span className="badge br plain">Para equipes</span>
                </div>
                <p className="mut">Para a clínica com recepção e mais de um profissional.</p>
                <ul className="lp-list">
                  <li>
                    <Icon name="check" /> Até 5 usuários
                  </li>
                  <li>
                    <Icon name="check" /> Tudo do Start
                  </li>
                  <li>
                    <Icon name="check" /> Distribuição de conversas entre a equipe
                  </li>
                </ul>
              </article>
            </div>
            <div className="row" style={{ marginTop: 32 }}>
              {contact ? (
                <a className="btn primary lp-cta" href={contact} target="_blank" rel="noopener noreferrer">
                  <Icon name="wa" /> Falar com a equipe MED.IA
                </a>
              ) : (
                <Link className="btn primary lp-cta" href={enter.href}>
                  {enter.label}
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap row" style={{ justifyContent: "space-between" }}>
          <span className="logo" style={{ fontSize: 16 }}>
            <i>M</i>MED.IA
          </span>
          <span className="small mut">
            © {new Date().getFullYear()} MED.IA · Atendimento administrativo para clínicas
          </span>
          <Link href="/login" className="small">
            Área da clínica
          </Link>
        </div>
      </footer>
    </div>
  );
}
