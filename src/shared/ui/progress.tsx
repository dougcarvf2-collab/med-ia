import { cn } from "./cn";

/** Barra decorativa: o número correspondente sempre aparece em texto ao lado. */
export function Progress({
  value,
  className,
  barClassName,
}: {
  value: number;
  className?: string;
  barClassName?: string;
}) {
  return (
    <span className={cn("block h-2 overflow-hidden rounded-full bg-muted", className)} aria-hidden="true">
      <span className={cn("block h-full rounded-full bg-primary", barClassName)} style={{ width: `${value}%` }} />
    </span>
  );
}
