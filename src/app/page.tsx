import type { Metadata } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import Link from "next/link";
import { LinkSession } from "@/core/auth/link-session";
import { createClient } from "@/infrastructure/supabase/server";
import { Badge } from "@/shared/ui/badge";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/ui/cn";
import { Icon } from "@/shared/ui/icons";
import { BrandLogo, MARK_ARCHES } from "./_home/brand-logo";
import { PLANS, SOON, STEPS, TESTIMONIALS, TRUST } from "./_home/content";
import { HeroScene } from "./_home/hero-scene";
import css from "./_home/home.module.css";
import { Reveal } from "./_home/reveal";
import { Showcase } from "./_home/showcase";
import { Testimonials } from "./_home/testimonials";

const display = Bricolage_Grotesque({ subsets: ["latin"], display: "swap", variable: "--font-bricolage" });

export const metadata: Metadata = {
  title: { absolute: "MED.IA · Atendimento, contatos e agenda para clínicas" },
  description:
    "WhatsApp com toda a equipe, contatos com histórico e agenda: o atendimento administrativo da clínica em um só lugar.",
  icons: { icon: "/marca/med-ia-simbolo.svg" },
};

const WRAP = "mx-auto w-full max-w-6xl px-5 sm:px-6";
const H2 = "font-display text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl";
const DARK = "bg-[#0a2f33] text-white";
const MINT = "bg-[#4fd1c9] text-[#0a2f33] hover:bg-[#7fe8e0]";
const GLASS = "bg-white/10 text-white hover:bg-white/20";
const at = (seconds: number) => ({ "--d": `${seconds}s` }) as React.CSSProperties;

/** Telefone de contato comercial (só dígitos, com DDI). Opcional: sem ele, a página mostra só "Entrar". */
function contactHref() {
  const phone = (process.env.NEXT_PUBLIC_CONTACT_WHATSAPP ?? "").replace(/\D/g, "");
  if (phone.length < 10) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent("Olá! Quero conhecer o MED.IA para a minha clínica.")}`;
}

function Actions({ contact, enter }: { contact: string | null; enter: { href: string; label: string } }) {
  const size = buttonVariants({ size: "lg" });
  return (
    <div className="flex flex-wrap gap-3">
      {contact && (
        <a className={cn(size, MINT)} href={contact} target="_blank" rel="noopener noreferrer">
          <Icon name="wa" /> Quero conhecer
        </a>
      )}
      <Link className={cn(size, contact ? GLASS : MINT)} href={enter.href}>
        {enter.label}
      </Link>
    </div>
  );
}

/** Curvas da logo em tamanho grande, só como desenho de fundo. */
function Arches({ className }: { className?: string }) {
  return (
    <svg viewBox="9 14 22 17" className={cn("pointer-events-none absolute", className)} fill="none" aria-hidden="true">
      <path
        d={MARK_ARCHES}
        pathLength={1}
        className={css.draw}
        stroke="#4fd1c9"
        strokeOpacity={0.16}
        strokeWidth={2.6}
        strokeLinecap="round"
      />
    </svg>
  );
}

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const contact = contactHref();
  const enter = user ? { href: "/painel", label: "Ir para o painel" } : { href: "/login", label: "Entrar" };
  const nav = [
    ["#sistema", "O sistema"],
    ["#como-funciona", "Como funciona"],
    ["#seguranca", "Segurança"],
    ...(TESTIMONIALS.length ? [["#depoimentos", "Depoimentos"]] : []),
    ["#planos", "Planos"],
  ];

  return (
    <div className={cn(display.variable, "min-h-dvh overflow-x-clip bg-background")}>
      <header className={cn(DARK, "sticky top-0 z-20 border-b border-white/10")}>
        <div className={cn(WRAP, "flex h-18 items-center justify-between gap-6")}>
          <Link href="/" aria-label="MED.IA, página inicial" className="focus-visible:outline-[#4fd1c9]">
            <BrandLogo onDark />
          </Link>
          <nav aria-label="Seções" className="hidden gap-8 font-medium text-white/75 md:flex">
            {nav.map(([href, label]) => (
              <a key={href} href={href} className="transition-colors hover:text-white">
                {label}
              </a>
            ))}
          </nav>
          <Link className={cn(buttonVariants(), GLASS)} href={enter.href}>
            {enter.label}
          </Link>
        </div>
      </header>

      <main>
        <section className={cn(DARK, "relative overflow-hidden")}>
          <Arches className="-right-24 -bottom-24 w-[820px] max-w-none max-lg:hidden" />
          <div
            className={cn(
              WRAP,
              "relative grid grid-cols-1 items-center gap-14 pt-14 pb-20 lg:min-h-[calc(100dvh-72px)] lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:py-16",
            )}
          >
            <div className="flex flex-col items-start gap-7">
              <LinkSession />
              <h1
                className={cn(
                  css.rise,
                  "font-display text-[44px] leading-[1.02] font-semibold tracking-tight text-balance sm:text-6xl xl:text-7xl",
                )}
              >
                Da primeira mensagem ao horário marcado.
              </h1>
              <p className={cn(css.rise, "max-w-lg text-lg leading-8 text-white/80")} style={at(0.12)}>
                O MED.IA reúne o WhatsApp, os contatos e a agenda da clínica em um só lugar. A equipe atende junto e
                nenhuma conversa se perde.
              </p>
              <div className={css.rise} style={at(0.24)}>
                <Actions contact={contact} enter={enter} />
              </div>
            </div>
            <HeroScene />
          </div>
        </section>

        <section id="sistema" className="scroll-mt-18 py-20 lg:py-28">
          <div className={WRAP}>
            <Reveal className="mb-12 flex max-w-2xl flex-col gap-4 lg:mb-16">
              <h2 className={H2}>Tudo o que a recepção usa, junto</h2>
              <p className="text-lg leading-8 text-muted-foreground">
                Chega de conversa espalhada, contato sem retorno e agenda em outro lugar. Estas são as telas do sistema.
              </p>
            </Reveal>
            <Reveal>
              <Showcase />
            </Reveal>
            <Reveal className="mt-16 grid gap-x-12 gap-y-8 border-t pt-10 md:grid-cols-2">
              {SOON.map((f) => (
                <div key={f.title} className="flex gap-4">
                  <Icon name={f.icon} size={22} className="mt-0.5 shrink-0 text-primary" />
                  <div className="flex flex-col gap-1">
                    <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                      {f.title} <Badge dot={false}>Em breve</Badge>
                    </h3>
                    <p className="text-[15px] leading-6 text-muted-foreground">{f.text}</p>
                  </div>
                </div>
              ))}
            </Reveal>
          </div>
        </section>

        <section id="como-funciona" className="scroll-mt-18 bg-card py-20 lg:py-28">
          <div className={WRAP}>
            <Reveal className="mb-14 max-w-2xl">
              <h2 className={H2}>Três passos para começar</h2>
            </Reveal>
            <ol className="grid gap-10 md:grid-cols-3 md:gap-0">
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  <Reveal delay={i * 0.18} className="flex flex-col gap-3 md:pr-10">
                    <span className="mb-3 flex items-center md:-mr-10">
                      <span className="grid size-12 shrink-0 place-items-center rounded-2xl rounded-bl-md bg-primary font-display text-xl font-semibold text-primary-foreground">
                        {i + 1}
                      </span>
                      {i < STEPS.length - 1 && (
                        <span className={cn(css.line, "hidden h-0.5 flex-1 bg-primary/25 md:block")} style={at(0.4)} />
                      )}
                    </span>
                    <h3 className="font-display text-2xl leading-tight font-semibold">{s.title}</h3>
                    <p className="text-base leading-7 text-muted-foreground">{s.text}</p>
                  </Reveal>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <Testimonials items={TESTIMONIALS} />

        <section id="seguranca" className={cn(DARK, "scroll-mt-18 py-20 lg:py-28")}>
          <div className={cn(WRAP, "grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20")}>
            <Reveal>
              <h2 className={H2}>Feito para respeitar o consultório</h2>
            </Reveal>
            <ul className="flex flex-col divide-y divide-white/15">
              {TRUST.map((t, i) => (
                <li key={t.title} className="py-7 first:pt-0 last:pb-0">
                  <Reveal delay={i * 0.1} className="flex gap-5">
                    <Icon name={t.icon} size={26} className="mt-0.5 shrink-0 text-[#4fd1c9]" />
                    <div className="flex flex-col gap-1.5">
                      <h3 className="font-display text-xl font-semibold">{t.title}</h3>
                      <p className="text-base leading-7 text-white/75">{t.text}</p>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="planos" className="scroll-mt-18 py-20 lg:py-28">
          <div className={cn(WRAP, "grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16")}>
            <Reveal className="flex flex-col items-start gap-4">
              <h2 className={H2}>Um plano para cada tamanho</h2>
              <p className="text-lg leading-8 text-muted-foreground">
                Valores sob consulta, de acordo com a equipe da clínica.
              </p>
              {contact && (
                <a
                  className={cn(buttonVariants({ size: "lg" }), "mt-2")}
                  href={contact}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Icon name="wa" /> Falar com a equipe MED.IA
                </a>
              )}
            </Reveal>
            <Reveal className="grid gap-5 sm:grid-cols-2" delay={0.1}>
              {PLANS.map((p) => (
                <article
                  key={p.name}
                  className={cn(
                    "flex flex-col gap-5 rounded-3xl rounded-bl-lg border p-7",
                    p.featured ? cn(DARK, "border-transparent") : "bg-card",
                  )}
                >
                  <div className="flex flex-col gap-2">
                    <h3 className="font-display text-2xl font-semibold">{p.name}</h3>
                    <p className={cn("text-[15px] leading-6", p.featured ? "text-white/75" : "text-muted-foreground")}>
                      {p.text}
                    </p>
                  </div>
                  <ul className="flex flex-col gap-3 text-[15px] leading-6">
                    {p.items.map((t) => (
                      <li key={t} className="flex gap-3">
                        <Icon
                          name="check"
                          size={18}
                          className={cn("mt-0.5 shrink-0", p.featured ? "text-[#4fd1c9]" : "text-primary")}
                        />
                        {t}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </Reveal>
          </div>
        </section>
      </main>

      <footer className={cn(DARK, "relative overflow-hidden")}>
        <div className={cn(WRAP, "flex flex-col gap-16 pt-20 pb-10")}>
          <div className="flex flex-col items-start gap-8 lg:flex-row lg:items-end lg:justify-between">
            <p className={cn(H2, "max-w-2xl")}>Organize o atendimento da clínica com o MED.IA.</p>
            <Actions contact={contact} enter={enter} />
          </div>
          <div className="flex flex-col gap-5 border-t border-white/15 pt-8 sm:flex-row sm:items-center sm:justify-between">
            <BrandLogo onDark className="h-8 self-start" />
            <span className="text-[13px] text-white/70">
              © {new Date().getFullYear()} MED.IA · Atendimento administrativo para clínicas
            </span>
            <Link href="/login" className="text-[13px] font-medium text-[#4fd1c9] hover:underline">
              Área da clínica
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
