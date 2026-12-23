import { ChevronDown, Search } from "lucide-react";
import { cn } from "./cn";

const control =
  "w-full min-w-0 rounded-lg border border-input bg-card text-base font-normal text-foreground shadow-xs transition-[border-color,box-shadow] placeholder:text-muted-foreground/80 focus:border-ring focus:ring-3 focus:ring-ring/20 focus:outline-none disabled:opacity-60 md:text-sm";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(control, "h-10 px-3", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn(control, "min-h-22 resize-y px-3 py-2.5 leading-5", className)} {...props} />;
}

/**
 * Select nativo com o visual do tema: funciona em formulários do servidor e abre o seletor do celular.
 * A `key` faz o campo mostrar o valor recém-salvo: o React volta o formulário ao valor inicial depois do envio.
 */
export function NativeSelect({
  className,
  wrapperClassName,
  ...props
}: React.ComponentProps<"select"> & { wrapperClassName?: string }) {
  return (
    <span className={cn("relative block min-w-0", wrapperClassName)}>
      <select
        key={String(props.defaultValue)}
        className={cn(control, "h-10 cursor-pointer appearance-none truncate pr-9 pl-3", className)}
        {...props}
      />
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 opacity-60"
        aria-hidden="true"
      />
    </span>
  );
}

export function SearchInput({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <span className="relative block min-w-0">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input className={cn("pl-9", className)} {...props} />
    </span>
  );
}

/** Rótulo em volta do campo, com dica opcional ao lado. */
export function FormField({
  label,
  hint,
  className,
  children,
}: {
  label: React.ReactNode;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5 text-[13px] font-medium", className)}>
      <span className="flex flex-wrap items-baseline gap-x-1.5">
        {label}
        {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
      </span>
      {children}
    </label>
  );
}
