"use client";

import { useRef, useState, useTransition } from "react";
import { NativeSelect } from "./input";

/** Select que envia o formulário ao mudar (sem botão "Salvar"). A ação devolve o texto do erro quando recusa. */
export function AutoSubmitSelect({
  action,
  hidden,
  name,
  value,
  options,
  label,
  className,
  selectClassName,
}: {
  action: (form: FormData) => Promise<string | void>;
  hidden: Record<string, string>;
  name: string;
  value: string;
  options: readonly (readonly [string, string])[];
  label: string;
  className?: string;
  selectClassName?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <form ref={ref} action={(f) => start(async () => setError((await action(f)) ?? ""))} className={className}>
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <NativeSelect
        name={name}
        className={selectClassName}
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
      </NativeSelect>
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

/** Select de filtro: ao mudar, envia o formulário de busca em volta dele. */
export function FilterSelect(props: React.ComponentProps<typeof NativeSelect>) {
  return <NativeSelect {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
