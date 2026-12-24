import { cn } from "./cn";
import { Icon } from "./icons";

/** Tons usados pelos módulos (APPT_STATUS_TONE, CAMPAIGN_STATUS_TONE). Vazio é neutro. */
export type Tone = "" | "ok" | "er" | "wa" | "in" | "br";

export const TONE_SOFT: Record<Tone, string> = {
  "": "bg-muted text-muted-foreground",
  ok: "bg-success-soft text-success",
  er: "bg-destructive-soft text-destructive",
  wa: "bg-warning-soft text-warning",
  in: "bg-info-soft text-info",
  br: "bg-brand-soft text-primary",
};
export const TONE_FILL: Record<Tone, string> = {
  "": "bg-muted-foreground",
  ok: "bg-success",
  er: "bg-destructive",
  wa: "bg-warning",
  in: "bg-info",
  br: "bg-primary",
};

const TAG_TONE: Record<string, Tone> = { teal: "br", green: "ok", red: "er", amber: "wa", blue: "in" };

/** Selo de estado: ponto colorido e texto (estado nunca só pela cor). */
export function Badge({
  tone = "",
  dot = true,
  className,
  children,
}: {
  tone?: string;
  dot?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TONE_SOFT[tone as Tone] ?? TONE_SOFT[""],
        className,
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Etiqueta de contato, na cor escolhida pela clínica. */
export function TagBadge({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <Badge tone={TAG_TONE[color] ?? ""} dot={false} className="rounded-md px-2">
      {children}
    </Badge>
  );
}

/** Etiqueta que veio do WhatsApp do celular (só leitura). */
export function WhatsAppLabelBadge({ children }: { children: React.ReactNode }) {
  return (
    <Badge dot={false} className="max-w-full gap-1 rounded-md px-2">
      <Icon name="wa" size={12} />
      <span className="sr-only">Etiqueta do WhatsApp: </span>
      <span className="truncate">{children}</span>
    </Badge>
  );
}

export function TagDot({ color }: { color: string }) {
  return <span className={cn("size-2 rounded-full", TONE_FILL[TAG_TONE[color] ?? ""])} aria-hidden="true" />;
}
