import { FormField, Input } from "@/shared/ui/input";

export function CodeField() {
  return (
    <FormField label="Código de 6 números">
      <Input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        placeholder="000000"
        className="text-center font-mono text-lg tracking-[0.3em] md:text-lg"
      />
    </FormField>
  );
}
