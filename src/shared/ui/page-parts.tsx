import Link from "next/link";
import { TONE_SOFT, type Tone } from "./badge";
import { cn } from "./cn";
import { Icon, type IconName } from "./icons";
import { BrandArches } from "./logo";

/** Topo da página: voltar (opcional), título, descrição e ações. */
export function PageHeader({
  title,
  description,
  back,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  back?: { href: string; label: string };
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1">
        {back && <BackLink {...back} />}
        <h1 className="font-display text-[26px] leading-8 font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Faixa de abertura com as cores e as curvas da logo. Uma por área, só na tela de entrada. */
export function BrandBanner({
  title,
  description,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="relative isolate flex flex-wrap items-center justify-between gap-x-6 gap-y-5 overflow-hidden rounded-2xl rounded-bl-md bg-[#0a2f33] bg-[radial-gradient(70%_140%_at_100%_100%,#0f7f7a_0%,transparent_70%)] px-6 py-7 text-white shadow-lg shadow-[#0a2f33]/15 sm:px-8">
      <BrandArches className="-right-6 -bottom-16 -z-10 w-72" />
      <div className="flex min-w-0 flex-col gap-1.5">
        <h1 className="font-display text-3xl leading-9 font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-[15px] text-white/80">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex w-fit items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground"
    >
      <Icon name="left" size={16} /> {label}
    </Link>
  );
}

export function StatGrid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-3 max-lg:[&>*:last-child:nth-child(odd)]:col-span-2 sm:gap-4 lg:flex lg:*:flex-1">
      {children}
    </div>
  );
}

/** Indicador: rótulo, número e ícone. Com `href`, o cartão inteiro é um link. */
export function StatCard({
  label,
  value,
  note,
  icon,
  tone = "br",
  href,
}: {
  label: string;
  value: React.ReactNode;
  note?: string;
  icon: IconName;
  tone?: Tone;
  href?: string;
}) {
  const box = "flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs sm:p-5";
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="text-[13px] leading-5 font-medium text-muted-foreground">{label}</span>
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl rounded-bl-sm", TONE_SOFT[tone])}>
          <Icon name={icon} size={18} />
        </span>
      </span>
      <span className="mt-auto flex items-baseline gap-1.5">
        <b className="text-3xl leading-9 font-semibold tracking-tight tabular-nums">{value}</b>
        {note && <span className="text-[13px] text-muted-foreground tabular-nums">{note}</span>}
      </span>
    </>
  );
  return href ? (
    <Link
      href={href}
      className={cn(box, "transition-[border-color,box-shadow] hover:border-primary/50 hover:shadow-md")}
    >
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
  className,
}: {
  icon: IconName;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-6 py-14 text-center", className)}>
      <span className="mb-2 grid size-14 place-items-center rounded-2xl rounded-bl-md bg-brand-soft text-primary">
        <Icon name={icon} size={26} />
      </span>
      <h2 className="text-base font-semibold">{title}</h2>
      {children && <p className="max-w-md text-muted-foreground">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

type LinkItem = { href: string; label: React.ReactNode; active: boolean; count?: number };

/** Alternância entre visualizações (Lista | Quadro, Dia | Semana). */
export function Segmented({ label, items }: { label: string; items: LinkItem[] }) {
  return (
    <nav aria-label={label} className="inline-flex h-10 items-center gap-1 rounded-lg border bg-muted p-1">
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          aria-current={it.active ? "page" : undefined}
          className="inline-flex h-full items-center rounded-md px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current]:bg-card aria-[current]:text-foreground aria-[current]:shadow-sm"
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}

/** Filtros em linha; no celular, rolam na horizontal. */
export function FilterChips({ label, items, className }: { label: string; items: LinkItem[]; className?: string }) {
  return (
    <nav aria-label={label} className={cn("flex gap-2 overflow-x-auto p-0.5 [scrollbar-width:none]", className)}>
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          aria-current={it.active}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 text-[13px] font-medium transition-colors hover:border-input hover:bg-accent aria-[current=true]:border-primary aria-[current=true]:bg-primary aria-[current=true]:text-primary-foreground"
        >
          {it.label}
          {it.count !== undefined && <span className="text-xs tabular-nums opacity-70">{it.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  const link =
    "inline-flex h-8 items-center gap-1 rounded-lg border border-input bg-card px-3 text-[13px] font-medium shadow-xs hover:bg-accent";
  return (
    <nav className="flex items-center justify-between gap-3 border-t px-5 py-3" aria-label="Páginas">
      {page > 1 ? (
        <Link className={link} href={href(page - 1)}>
          <Icon name="left" size={16} /> Anterior
        </Link>
      ) : (
        <span />
      )}
      <span className="text-[13px] text-muted-foreground tabular-nums">
        Página {page} de {pages}
      </span>
      {page < pages ? (
        <Link className={link} href={href(page + 1)}>
          Próxima <Icon name="right" size={16} />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
