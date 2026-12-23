import { cn } from "./cn";

export function Logo({ className, markClassName }: { className?: string; markClassName?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5 text-lg font-bold tracking-tight", className)}>
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground",
          markClassName,
        )}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.25}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2.5 12.5h4l2.5-7 5 13 2.5-6h5" />
        </svg>
      </span>
      MED.IA
    </span>
  );
}
