import { CircleAlert, CircleCheck } from "lucide-react";
import { cn } from "./cn";

/** Aviso na página. `role="alert"` para erro de envio; `role="status"` para informação. */
export function Alert({
  tone,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "role"> & { tone: "ok" | "err"; role: "alert" | "status" }) {
  const Mark = tone === "ok" ? CircleCheck : CircleAlert;
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-[13px] leading-5 font-medium [&_a]:underline [&_a]:underline-offset-2",
        tone === "ok"
          ? "border-success/20 bg-success-soft text-success"
          : "border-destructive/20 bg-destructive-soft text-destructive",
        className,
      )}
      {...props}
    >
      <Mark className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
