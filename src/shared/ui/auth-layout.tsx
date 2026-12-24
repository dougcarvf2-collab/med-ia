import Image from "next/image";
import { Icon, type IconName } from "./icons";
import clinica from "./img/clinica.webp";
import { BrandArches, Logo } from "./logo";

const POINTS: { icon: IconName; text: string }[] = [
  { icon: "chat", text: "WhatsApp oficial com a equipe toda" },
  { icon: "users", text: "Contatos com etiquetas e histórico" },
  { icon: "shield", text: "Dados de cada clínica isolados e protegidos" },
];

/** Telas de acesso: painel da marca à esquerda (some no celular) e o formulário à direita. */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-card lg:grid-cols-2">
      <aside
        className="relative isolate hidden flex-col justify-between gap-10 overflow-hidden bg-[#0a2f33] p-14 text-white lg:flex"
        aria-hidden="true"
      >
        <Image src={clinica} alt="" fill sizes="50vw" className="-z-20 object-cover" />
        <span className="absolute inset-0 -z-10 bg-linear-to-t from-[#0a2f33] via-[#0a2f33]/80 to-[#0a2f33]/35" />
        <BrandArches className="-right-24 -bottom-16 -z-10 w-[520px]" />
        <Logo onDark className="self-start" />
        <div className="flex flex-col gap-8">
          <p className="max-w-md font-display text-[42px] leading-[1.1] font-semibold tracking-tight text-balance">
            Atendimento, contatos e agenda da clínica em um só lugar.
          </p>
          <ul className="flex flex-col gap-4">
            {POINTS.map((p) => (
              <li key={p.text} className="flex items-center gap-3 text-[15px] text-white/85">
                <span className="grid size-9 place-items-center rounded-xl rounded-bl-sm bg-white/10 backdrop-blur-sm text-sidebar-primary">
                  <Icon name={p.icon} />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-white/70">Assuntos administrativos apenas. O MED.IA não é prontuário.</p>
      </aside>
      <div className="grid place-items-center px-6 py-10">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <Logo className="self-start lg:hidden" />
          {children}
        </div>
      </div>
    </div>
  );
}

export function AuthTitle({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="font-display text-3xl leading-9 font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{children}</p>
    </div>
  );
}
