"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { cn } from "@/shared/ui/cn";
import { Icon } from "@/shared/ui/icons";
import { SCREENS, type Screen } from "./content";
import css from "./home.module.css";

function Shot({ s, sizes }: { s: Screen; sizes: string }) {
  return (
    <div className="overflow-hidden rounded-2xl rounded-bl-md border bg-card p-1.5 shadow-2xl shadow-[#0a2f33]/20">
      <Image src={s.image} alt={s.alt} sizes={sizes} placeholder="blur" className="h-auto w-full rounded-xl" />
    </div>
  );
}

/** As telas do sistema. No computador, abas ao lado da imagem; no celular, uma abaixo da outra. */
export function Showcase() {
  const [current, setCurrent] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const active = SCREENS[current];

  function onKeyDown(e: React.KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (current + step + SCREENS.length) % SCREENS.length;
    setCurrent(next);
    tabs.current[next]?.focus();
  }

  return (
    <>
      <div className="flex flex-col gap-14 lg:hidden">
        {SCREENS.map((s) => (
          <article key={s.id} className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <h3 className="font-display text-2xl leading-tight font-semibold">{s.title}</h3>
              <p className="text-base leading-7 text-muted-foreground">{s.text}</p>
            </div>
            <Shot s={s} sizes="100vw" />
          </article>
        ))}
      </div>

      <div className="hidden items-center gap-12 lg:grid lg:grid-cols-[340px_minmax(0,1fr)]">
        <div role="tablist" aria-label="Telas do sistema" aria-orientation="vertical" onKeyDown={onKeyDown}>
          {SCREENS.map((s, i) => {
            const on = i === current;
            return (
              <button
                key={s.id}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`tela-${s.id}`}
                aria-selected={on}
                aria-controls="tela-painel"
                tabIndex={on ? 0 : -1}
                onClick={() => setCurrent(i)}
                className={cn(
                  "flex w-full gap-4 rounded-2xl p-4 text-left transition-colors",
                  on ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "grid size-11 shrink-0 place-items-center rounded-xl transition-colors",
                    on ? "bg-primary text-primary-foreground" : "bg-brand-soft text-primary",
                  )}
                >
                  <Icon name={s.icon} size={20} />
                </span>
                <span className="flex min-w-0 flex-col justify-center">
                  <span className="text-base font-semibold">{s.label}</span>
                  <span
                    className={cn(
                      "grid transition-[grid-template-rows] duration-300",
                      on ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                    )}
                  >
                    <span className="overflow-hidden text-[15px] leading-6 text-muted-foreground">{s.text}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <div role="tabpanel" id="tela-painel" aria-labelledby={`tela-${active.id}`}>
          <div key={active.id} className={css.screen}>
            <h3 className="mb-5 font-display text-3xl font-semibold tracking-tight">{active.title}</h3>
            <Shot s={active} sizes="(min-width: 1200px) 760px, 60vw" />
          </div>
        </div>
      </div>
    </>
  );
}
