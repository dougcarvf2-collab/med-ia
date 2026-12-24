import Image from "next/image";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/ui/cn";
import type { Testimonial } from "./content";
import css from "./home.module.css";
import { Reveal } from "./reveal";

/** Depoimentos de clínicas. Os marcados com `example` são fictícios e aparecem identificados. */
export function Testimonials({ items, className }: { items: Testimonial[]; className?: string }) {
  if (items.length === 0) return null;
  return (
    <section id="depoimentos" className={cn("scroll-mt-16 py-20 lg:py-28", className)}>
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-6">
        <Reveal className="mb-12 flex max-w-2xl flex-col gap-4">
          <h2 className="font-display text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl">
            Quem usa no dia a dia da clínica
          </h2>
          {items.some((t) => t.example) && (
            <p className="text-base leading-7 text-muted-foreground">
              Exemplos ilustrativos: as pessoas e os textos abaixo são fictícios, e as fotos foram criadas por
              inteligência artificial.
            </p>
          )}
        </Reveal>
        <div className={cn("grid gap-6", items.length > 1 && "md:grid-cols-2", items.length > 2 && "lg:grid-cols-3")}>
          {items.map((t, i) => (
            <Reveal key={t.name + t.clinic} delay={i * 0.1}>
              <figure
                className={cn(css.lift, "flex h-full flex-col gap-6 rounded-3xl rounded-bl-lg border bg-card p-7")}
              >
                <blockquote className="flex-1 font-display text-xl leading-8 text-pretty">“{t.quote}”</blockquote>
                <figcaption className="flex items-center gap-3">
                  {t.photo ? (
                    <Image
                      src={t.photo}
                      alt=""
                      width={64}
                      height={64}
                      className="size-16 rounded-2xl rounded-bl-md object-cover"
                    />
                  ) : (
                    <Avatar name={t.name} className="size-16" />
                  )}
                  <span className="flex min-w-0 flex-col items-start">
                    <span className="flex flex-wrap items-center gap-2 font-semibold">
                      {t.name} {t.example && <Badge dot={false}>Fictício</Badge>}
                    </span>
                    <span className="text-[13px] text-muted-foreground">
                      {t.role}, {t.clinic}
                    </span>
                  </span>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
