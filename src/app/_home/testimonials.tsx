import Image from "next/image";
import { Avatar } from "@/shared/ui/avatar";
import { cn } from "@/shared/ui/cn";
import type { Testimonial } from "./content";
import { Reveal } from "./reveal";

/** Depoimentos de clínicas. Sem depoimentos reais em content.ts, a seção não é renderizada. */
export function Testimonials({ items, className }: { items: Testimonial[]; className?: string }) {
  if (items.length === 0) return null;
  return (
    <section id="depoimentos" className={cn("scroll-mt-16 py-20 lg:py-28", className)}>
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-6">
        <Reveal>
          <h2 className="mb-12 max-w-2xl font-display text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl">
            Quem usa no dia a dia da clínica
          </h2>
        </Reveal>
        <div className={cn("grid gap-6", items.length > 1 && "md:grid-cols-2", items.length > 2 && "lg:grid-cols-3")}>
          {items.map((t, i) => (
            <Reveal key={t.name + t.clinic} delay={i * 0.1}>
              <figure className="flex h-full flex-col gap-6 rounded-3xl rounded-bl-lg border bg-card p-7">
                <blockquote className="flex-1 font-display text-xl leading-8 text-pretty">“{t.quote}”</blockquote>
                <figcaption className="flex items-center gap-3">
                  {t.photo ? (
                    <Image src={t.photo} alt="" width={48} height={48} className="size-12 rounded-full object-cover" />
                  ) : (
                    <Avatar name={t.name} className="size-12" />
                  )}
                  <span className="flex flex-col">
                    <span className="font-semibold">{t.name}</span>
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
