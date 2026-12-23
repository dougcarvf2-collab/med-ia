import { cn } from "./cn";

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

const SIZE = { sm: "size-8 text-xs", default: "size-10 text-[13px]", lg: "size-16 text-xl" };

export function Avatar({
  name,
  size = "default",
  className,
}: {
  name: string;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-primary ring-1 ring-primary/15 ring-inset",
        SIZE[size],
        className,
      )}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
