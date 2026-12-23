import Link from "next/link";
import type { Metadata } from "next";
import { LinkSession } from "@/core/auth/link-session";
import { createClient } from "@/infrastructure/supabase/server";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { buttonVariants } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { cn } from "@/shared/ui/cn";
import { Icon, type IconName } from "@/shared/ui/icons";
import { Logo } from "@/shared/ui/logo";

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

const TRUST = [
  "Os dados de cada clínica ficam isolados e só a equipe dela tem acesso.",
  "Cada pessoa da equipe tem um papel, com permissões controladas no servidor.",
  "O MED.IA cuida do relacionamento e do atendimento administrativo. Não é prontuário e não faz diagnóstico nem orientação clínica.",
];

const PLANS = [
  {
    name: "Start",
    text: "Para o consultório que está organizando o atendimento.",
    items: ["Até 2 usuários", "Atendimento no WhatsApp oficial", "Contatos, etiquetas e histórico"],
  },
  {
    name: "Professional",
    text: "Para a clínica com recepção e mais de um profissional.",
    items: ["Até 5 usuários", "Tudo do Start", "Distribuição de conversas entre a equipe"],
    featured: true,
  },
];

const PREVIEW = [
  { name: "Mariana Costa", last: "Pode ser na terça de manhã?", time: "2 min", active: true },
  { name: "Roberto Lima", last: "Qual o endereço da clínica?", time: "9 min" },
  { name: "Juliana Ferreira", last: "Preciso remarcar minha consulta", time: "24 min" },
];

const WRAP = "mx-auto w-full max-w-6xl px-5 sm:px-6";

function SectionTitle({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-10 flex max-w-2xl flex-col gap-3">
      <h2 className="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
      <p className="text-base leading-7 text-muted-foreground">{children}</p>
    </div>
  );
}

function CheckList({ items, className }: { items: string[]; className?: string }) {
  return (
    <ul className={cn("flex flex-col gap-3 text-[15px] leading-6", className)}>
      {items.map((t) => (
        <li key={t} className="flex items-start gap-3">
          <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-brand-soft text-primary">
            <Icon name="check" size={13} />
          </span>
          {t}
        </li>
      ))}
    </ul>
  );
}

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
    <div className="min-h-dvh bg-card">
      <header className="sticky top-0 z-10 border-b bg-card/90 backdrop-blur-md">
        <div className={cn(WRAP, "flex h-16 items-center justify-between gap-6")}>
          <Link href="/" aria-label="MED.IA, página inicial">
            <Logo />
          </Link>
          <nav aria-label="Seções" className="ml-auto hidden gap-7 font-medium text-muted-foreground md:flex">
            <a href="#recursos" className="hover:text-foreground">
              Recursos
            </a>
            <a href="#como-funciona" className="hover:text-foreground">
              Como funciona
            </a>
            <a href="#planos" className="hover:text-foreground">
              Planos
            </a>
          </nav>
          <Link className={buttonVariants()} href={enter.href}>
            {enter.label}
          </Link>
        </div>
      </header>

      <main>
        <section className="overflow-hidden bg-[#0a2f33] bg-[radial-gradient(70%_90%_at_85%_100%,#0f7f7a_0%,transparent_70%)] text-white">
          <div className={cn(WRAP, "grid items-center gap-12 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:py-24")}>
            <div className="flex flex-col items-start gap-6">
              <LinkSession />
              <h1 className="text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[56px]">
                Atendimento, contatos e agenda da clínica em um só lugar.
              </h1>
              <p className="max-w-xl text-lg leading-8 text-white/80">
                O MED.IA organiza o WhatsApp da clínica, guarda o histórico de cada contato e deixa a equipe toda
                trabalhando junto, sem perder conversa.
              </p>
              <div className="flex flex-wrap gap-3">
                {contact && (
                  <a
                    className={cn(buttonVariants({ size: "lg" }), "bg-[#4fd1c9] text-[#0a2f33] hover:bg-[#7fe0da]")}
                    href={contact}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Icon name="wa" /> Quero conhecer
                  </a>
                )}
                <Link
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    contact
                      ? "bg-white/10 text-white hover:bg-white/20"
                      : "bg-[#4fd1c9] text-[#0a2f33] hover:bg-[#7fe0da]",
                  )}
                  href={enter.href}
                >
                  {enter.label}
                </Link>
              </div>
            </div>

            <div
              className="overflow-hidden rounded-2xl bg-card text-foreground shadow-2xl ring-1 ring-white/15"
              aria-hidden="true"
            >
              <div className="flex items-center justify-between border-b px-5 py-4">
                <b className="text-base font-semibold">Atendimento</b>
                <Badge tone="br" dot={false}>
                  Pendentes · 3
                </Badge>
              </div>
              <div className="p-2">
                {PREVIEW.map((p) => (
                  <div
                    key={p.name}
                    className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5", p.active && "bg-brand-soft")}
                  >
                    <Avatar name={p.name} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-baseline justify-between gap-2">
                        <b className="truncate font-semibold">{p.name}</b>
                        <span className="shrink-0 text-xs text-muted-foreground">{p.time}</span>
                      </span>
                      <span className="truncate text-[13px] text-muted-foreground">{p.last}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-2 border-t bg-muted/60 p-5">
                <div className="max-w-[80%] self-start rounded-2xl rounded-bl-md bg-card px-3.5 py-2 shadow-xs">
                  Olá! Gostaria de marcar uma primeira consulta.
                </div>
                <div className="max-w-[80%] self-end rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-primary-foreground shadow-xs">
                  Claro, Mariana! Você prefere manhã ou tarde?
                </div>
                <div className="max-w-[80%] self-start rounded-2xl rounded-bl-md bg-card px-3.5 py-2 shadow-xs">
                  Pode ser na terça de manhã?
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="recursos" className="scroll-mt-16 py-16 lg:py-24">
          <div className={WRAP}>
            <SectionTitle title="O que o MED.IA resolve">
              Conversas espalhadas, contatos sem retorno e nenhum histórico centralizado. Tudo isso vira um fluxo só.
            </SectionTitle>
            <div className="grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <article key={f.title} className="flex flex-col gap-2.5">
                  <span className="mb-1.5 flex items-center justify-between">
                    <span className="grid size-11 place-items-center rounded-xl bg-brand-soft text-primary">
                      <Icon name={f.icon} size={22} />
                    </span>
                    {f.soon && <Badge dot={false}>Em breve</Badge>}
                  </span>
                  <h3 className="text-lg font-semibold">{f.title}</h3>
                  <p className="text-[15px] leading-6 text-muted-foreground">{f.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="como-funciona" className="scroll-mt-16 border-y bg-background py-16 lg:py-24">
          <div className={WRAP}>
            <SectionTitle title="Como funciona">
              Sem instalação. A clínica começa a usar pelo navegador, no computador ou no celular.
            </SectionTitle>
            <ol className="grid gap-8 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex flex-col gap-2.5 border-t-2 border-primary pt-5">
                  <span className="text-3xl font-semibold text-primary tabular-nums">{i + 1}</span>
                  <h3 className="text-lg font-semibold">{s.title}</h3>
                  <p className="text-[15px] leading-6 text-muted-foreground">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="py-16 lg:py-24">
          <div className={cn(WRAP, "grid gap-10 lg:grid-cols-2 lg:items-center")}>
            <div className="flex flex-col gap-5">
              <span className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-primary">
                <Icon name="shield" size={28} />
              </span>
              <h2 className="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
                Dados protegidos e uso responsável
              </h2>
            </div>
            <CheckList items={TRUST} className="gap-5" />
          </div>
        </section>

        <section id="planos" className="scroll-mt-16 border-t bg-background py-16 lg:py-24">
          <div className={WRAP}>
            <SectionTitle title="Planos">Valores sob consulta, de acordo com o tamanho da clínica.</SectionTitle>
            <div className="grid gap-5 md:grid-cols-2">
              {PLANS.map((p) => (
                <Card
                  key={p.name}
                  className={cn("flex flex-col gap-4 p-7", p.featured && "border-primary ring-1 ring-primary")}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-semibold">{p.name}</h3>
                    {p.featured && (
                      <Badge tone="br" dot={false}>
                        Para equipes
                      </Badge>
                    )}
                  </div>
                  <p className="text-[15px] text-muted-foreground">{p.text}</p>
                  <CheckList items={p.items} />
                </Card>
              ))}
            </div>
            <div className="mt-8">
              {contact ? (
                <a className={buttonVariants({ size: "lg" })} href={contact} target="_blank" rel="noopener noreferrer">
                  <Icon name="wa" /> Falar com a equipe MED.IA
                </a>
              ) : (
                <Link className={buttonVariants({ size: "lg" })} href={enter.href}>
                  {enter.label}
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t py-8">
        <div className={cn(WRAP, "flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between")}>
          <Logo className="text-base" />
          <span className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} MED.IA · Atendimento administrativo para clínicas
          </span>
          <Link href="/login" className="text-[13px] font-medium text-primary hover:underline">
            Área da clínica
          </Link>
        </div>
      </footer>
    </div>
  );
}
