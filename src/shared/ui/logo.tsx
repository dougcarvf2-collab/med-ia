import { cn } from "./cn";

/** Curvas do "m": as duas pontas da conversa e, no meio, quem faz a ponte. Reaproveitadas no fundo da página inicial. */
export const MARK_ARCHES = "M11 29V20.5a4.5 4.5 0 0 1 9 0V29M20 20.5a4.5 4.5 0 0 1 9 0V29";

/** Curvas da logo em tamanho grande, só como desenho de fundo. A cor vem do texto (`text-*`). */
export function BrandArches({ className, pathClassName }: { className?: string; pathClassName?: string }) {
  return (
    <svg
      viewBox="9 14 22 17"
      className={cn("pointer-events-none absolute text-[#4fd1c9]/15", className)}
      fill="none"
      aria-hidden="true"
    >
      <path
        d={MARK_ARCHES}
        pathLength={1}
        className={pathClassName}
        stroke="currentColor"
        strokeWidth={2.6}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Logo MED.IA, em todas as telas. O nome é desenho, não fonte; os arquivos para outros usos ficam em public/marca. */
export function Logo({ onDark = false, className }: { onDark?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 171 40" className={cn("h-9 w-auto", className)} role="img" aria-label="MED.IA">
      <path
        className={onDark ? "fill-[#4fd1c9]" : "fill-primary"}
        d="M12 2H28A10 10 0 0 1 38 12V28A10 10 0 0 1 28 38H5A3 3 0 0 1 2 35V12A10 10 0 0 1 12 2Z"
      />
      <g className={onDark ? "text-[#0a2f33]" : "text-primary-foreground"}>
        <path
          d={MARK_ARCHES}
          fill="none"
          stroke="currentColor"
          strokeWidth={3.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="20" cy="10.6" r="2.4" fill="currentColor" />
      </g>
      <path
        className={onDark ? "fill-white" : "fill-foreground"}
        d="M52.27 31.5V8.5H59.83L65.93 25.78H66.07L72.02 8.5H79.24V31.5H74.5L74.74 13.59H74.43L67.84 31.5H63.52L57.04 13.59H56.73L56.97 31.5ZM84.07 31.5V8.5H89.12V31.5ZM87.59 31.5V27.39H101.39V31.5ZM87.59 21.74V18.01H99.68V21.74ZM87.59 12.61V8.5H101.35V12.61ZM107.58 31.5V27.39H114.13Q115.98 27.39 117.25 26.59Q118.52 25.78 119.18 24.16Q119.84 22.54 119.84 20.07Q119.84 18.12 119.44 16.71Q119.04 15.3 118.24 14.41Q117.44 13.52 116.24 13.07Q115.03 12.61 113.4 12.61H107.58V8.5H113.19Q117.33 8.5 119.97 9.86Q122.6 11.22 123.83 13.74Q125.07 16.27 125.07 19.79Q125.07 22.44 124.44 24.41Q123.82 26.38 122.75 27.74Q121.69 29.1 120.31 29.93Q118.94 30.77 117.39 31.13Q115.84 31.5 114.27 31.5ZM105.21 31.5V8.5H110.23V31.5ZM138.78 31.5V8.5H143.87V31.5ZM146.96 31.5 154.84 8.5H161.98L169.82 31.5H164.35L158.6 12.51H158.18L152.43 31.5ZM151.35 27.04V23.55H166.13V27.04Z"
      />
      <path
        className={onDark ? "fill-[#4fd1c9]" : "fill-primary"}
        d="M131.34 31.95Q129.74 31.95 128.94 31.26Q128.14 30.56 128.14 29.1Q128.14 27.6 128.94 26.9Q129.74 26.2 131.34 26.2Q133.02 26.2 133.83 26.9Q134.65 27.6 134.65 29.1Q134.65 31.95 131.34 31.95Z"
      />
    </svg>
  );
}
