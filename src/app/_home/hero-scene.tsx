import Image from "next/image";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/ui/cn";
import { Icon } from "@/shared/ui/icons";
import css from "./home.module.css";
import recepcao from "./img/recepcao.webp";

const at = (seconds: number) => ({ "--d": `${seconds}s` }) as React.CSSProperties;
const IN = "self-start rounded-bl-md bg-card shadow-sm";
const OUT = "self-end rounded-br-md bg-primary text-primary-foreground shadow-sm";
const BUBBLE = "max-w-[88%] rounded-2xl px-3.5 py-2 text-sm leading-snug";

function Typing({ delay }: { delay: number }) {
  return (
    <div
      className={cn(css.typing, "absolute bottom-0 left-0 flex gap-1 rounded-2xl rounded-bl-md bg-card px-4 py-3.5")}
      style={at(delay)}
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="size-1.5 rounded-full bg-muted-foreground"
          style={{ "--i": i } as React.CSSProperties}
        />
      ))}
    </div>
  );
}

/** Cena da abertura: na recepção, a conversa acontece e termina em um horário marcado. Pessoa e nome fictícios. */
export function HeroScene() {
  return (
    <div className="relative mx-auto flex w-full max-w-[540px] flex-col lg:mr-0" aria-hidden="true">
      <div
        className={cn(
          css.rise,
          "relative aspect-4/5 w-[88%] self-end overflow-hidden rounded-[36px] rounded-bl-xl shadow-2xl shadow-black/50",
        )}
      >
        <Image
          src={recepcao}
          alt=""
          fill
          priority
          sizes="(min-width: 640px) 475px, 88vw"
          className={cn(css.drift, "object-cover")}
        />
        <span className="absolute inset-0 bg-linear-to-t from-[#0a2f33]/80 via-[#0a2f33]/10 to-transparent" />
      </div>

      <div
        className={cn(
          css.rise,
          "relative -mt-36 w-[84%] overflow-hidden rounded-2xl rounded-bl-md bg-background/95 text-foreground shadow-2xl shadow-black/40 backdrop-blur-md sm:-mt-60 sm:w-[66%]",
        )}
        style={at(0.35)}
      >
        <div className="flex items-center gap-3 bg-card px-4 py-3">
          <Avatar name="Mariana Costa" size="sm" />
          <div className="flex flex-1 flex-col">
            <b className="text-[13px] leading-5 font-semibold">Mariana Costa</b>
            <span className="text-xs text-muted-foreground">Com Bruna, da recepção</span>
          </div>
          <span className={css.pop} style={at(4.6)}>
            <Badge tone="ok">Agendado</Badge>
          </span>
        </div>
        <div className="flex flex-col gap-2 px-4 pt-4 pb-9">
          <div className={cn(css.rise, BUBBLE, IN)} style={at(0.9)}>
            Olá! Gostaria de marcar uma primeira consulta.
          </div>
          <div className={cn(css.rise, BUBBLE, OUT)} style={at(1.7)}>
            Claro, Mariana! Você prefere manhã ou tarde?
          </div>
          <div className="relative">
            <Typing delay={2.3} />
            <div className={cn(css.rise, BUBBLE, IN, "w-fit")} style={at(3.1)}>
              Pode ser na terça de manhã?
            </div>
          </div>
        </div>
      </div>

      <div
        className={cn(
          css.pop,
          "relative -mt-5 flex w-[88%] self-end items-center gap-4 rounded-2xl border bg-card p-3.5 text-foreground shadow-2xl shadow-black/40 sm:-mr-5 sm:w-[70%]",
        )}
        style={at(4)}
      >
        <span className="flex w-14 shrink-0 flex-col items-center overflow-hidden rounded-xl border text-center">
          <span className="w-full bg-primary py-0.5 text-xs font-medium text-primary-foreground">Ter</span>
          <span className="text-xl leading-8 font-semibold tabular-nums">12</span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="font-semibold">Primeira consulta</b>
          <span className="text-[13px] text-muted-foreground">Mariana Costa · 09:00</span>
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-success-soft text-success">
          <Icon name="check" size={20} />
        </span>
      </div>
    </div>
  );
}
