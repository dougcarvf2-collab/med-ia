"use client";

import { useRef, useTransition } from "react";

/** Select que envia o formulário ao mudar (sem botão "Salvar"). Usado em situação de horário e no quadro. */
export function AutoSubmitSelect({
  action,
  hidden,
  name,
  value,
  options,
  label,
  className,
}: {
  action: (form: FormData) => Promise<void>;
  hidden: Record<string, string>;
  name: string;
  value: string;
  options: readonly (readonly [string, string])[];
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  return (
    <form ref={ref} action={(f) => start(() => action(f))} className={className}>
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <select
        name={name}
        defaultValue={value}
        aria-label={label}
        disabled={pending}
        onChange={() => ref.current?.requestSubmit()}
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </form>
  );
}
