"use client";

import { useRef } from "react";
import { PERIODS, WEEKDAYS, toTime, type Hours } from "@/modules/agenda/schema";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

/** Dois períodos por dia da semana. Dia vazio é folga. */
export function HoursFields({ hours }: { hours: Hours[] }) {
  const box = useRef<HTMLDivElement>(null);
  const field = (name: string) => box.current!.querySelector<HTMLInputElement>(`[name=${name}]`)!;
  const repeatMonday = () => {
    for (const p of PERIODS)
      for (const k of ["s", "e"]) for (const d of [2, 3, 4, 5]) field(`${k}${d}_${p}`).value = field(`${k}1_${p}`).value;
  };
  return (
    <div ref={box} className="flex flex-col">
      {WEEKDAYS.map((name, i) => {
        const day = hours.filter((h) => h.weekday === i + 1);
        return (
          <fieldset key={name} className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-2 border-b py-3 sm:grid-cols-[6rem_1fr_1fr] sm:items-center">
            <legend className="sr-only">{name}</legend>
            <span className="font-medium" aria-hidden="true">
              {name}
            </span>
            {PERIODS.map((p) => (
              <span key={p} className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
                <Input
                  type="time"
                  className="max-sm:px-2"
                  name={`s${i + 1}_${p}`}
                  defaultValue={day[p - 1] ? toTime(day[p - 1].start) : ""}
                  aria-label={`${name}, início do ${p}º período`}
                />
                às
                <Input
                  type="time"
                  className="max-sm:px-2"
                  name={`e${i + 1}_${p}`}
                  defaultValue={day[p - 1] ? toTime(day[p - 1].end) : ""}
                  aria-label={`${name}, fim do ${p}º período`}
                />
              </span>
            ))}
          </fieldset>
        );
      })}
      <Button type="button" variant="ghost" size="sm" className="mt-3 self-start" onClick={repeatMonday}>
        Repetir a segunda até sexta
      </Button>
    </div>
  );
}
