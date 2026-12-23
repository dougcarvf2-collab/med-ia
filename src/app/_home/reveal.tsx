"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/shared/ui/cn";
import css from "./home.module.css";

/** Mostra o conteúdo com um movimento leve quando ele entra na tela. Respeita "reduzir movimento". */
export function Reveal({
  delay = 0,
  className,
  children,
}: {
  delay?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "hidden" | "shown">("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    setState("hidden");
    const io = new IntersectionObserver(
      ([entry]) => {
        // Quem pula para o fim da página (link âncora) também precisa ver o que ficou acima.
        if (!entry.isIntersecting && entry.boundingClientRect.top > 0) return;
        setState("shown");
        io.disconnect();
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-state={state}
      className={cn(css.reveal, className)}
      style={{ "--d": `${delay}s` } as React.CSSProperties}
    >
      {children}
    </div>
  );
}
