import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/ui/cn";
import { Icon } from "@/shared/ui/icons";
import css from "./home.module.css";

const at = (seconds: number) => ({ "--d": `${seconds}s` }) as React.CSSProperties;
const IN = "self-start rounded-bl-md bg-card shadow-sm";
const OUT = "self-end rounded-br-md bg-primary text-primary-foreground shadow-sm";
const BUBBLE = "max-w-[82%] rounded-2xl px-4 py-2.5 text-[15px] leading-snug";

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

/** Cena da abertura: a conversa acontece e termina em um horário marcado. Ilustração, com nome fictício. */
export function HeroScene() {
  return (
    <div className="relative mx-auto w-full max-w-[500px] pb-12 lg:mr-0" aria-hidden="true">
      <div
        className={cn(css.rise, "overflow-hidden rounded-3xl bg-background text-foreground shadow-2xl")}
        style={at(0.15)}
      >
        <div className="flex items-center gap-3 bg-card px-5 py-4">
          <Avatar name="Mariana Costa" />
          <div className="flex flex-1 flex-col">
            <b className="font-semibold">Mariana Costa</b>
            <span className="text-xs text-muted-foreground">Com Bruna, da recepção</span>
          </div>
          <span className="grid">
            <span className={cn(css.pop, "col-start-1 row-start-1")} style={at(4.6)}>
              <Badge tone="ok">Agendado</Badge>
            </span>
          </span>
        </div>
        <div className="flex flex-col gap-2.5 px-5 pt-6 pb-24">
          <div className={cn(css.rise, BUBBLE, IN)} style={at(0.7)}>
            Olá! Gostaria de marcar uma primeira consulta.
          </div>
          <div className={cn(css.rise, BUBBLE, OUT)} style={at(1.6)}>
            Claro, Mariana! Você prefere manhã ou tarde?
          </div>
          <div className="relative">
            <Typing delay={2.2} />
            <div className={cn(css.rise, BUBBLE, IN, "w-fit")} style={at(3.05)}>
              Pode ser na terça de manhã?
            </div>
          </div>
        </div>
      </div>

      <div
        className={cn(
          css.pop,
          "absolute right-0 bottom-0 left-6 flex items-center gap-4 rounded-2xl border bg-card p-4 text-foreground shadow-2xl sm:-right-6 sm:left-16 sm:p-5",
        )}
        style={at(4)}
      >
        <span className="flex w-16 shrink-0 flex-col items-center overflow-hidden rounded-xl border text-center">
          <span className="w-full bg-primary py-0.5 text-xs font-medium text-primary-foreground">Ter</span>
          <span className="py-1 text-2xl leading-8 font-semibold tabular-nums">12</span>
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
