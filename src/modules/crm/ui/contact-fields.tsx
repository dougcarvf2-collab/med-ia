import { CONTACT_SOURCE, CONTACT_STATUS, SOURCE_LABEL, STATUS_LABEL, formatPhone, type ContactStatus } from "../schema";
import { Badge, type Tone } from "@/shared/ui/badge";
import { FormField, Input, NativeSelect, Textarea } from "@/shared/ui/input";

type Values = {
  name?: string;
  phone?: string;
  email?: string | null;
  status?: string;
  source?: string;
  notes?: string | null;
};

/** Campos do contato, usados no cadastro e na edição. */
export function ContactFields({ v = {} }: { v?: Values }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Nome">
          <Input name="name" defaultValue={v.name} autoComplete="off" required minLength={2} maxLength={120} />
        </FormField>
        <FormField label="Telefone (WhatsApp)">
          <Input
            name="phone"
            type="tel"
            inputMode="tel"
            placeholder="(11) 99999-0000"
            defaultValue={v.phone ? formatPhone(v.phone) : undefined}
            required
          />
        </FormField>
        <FormField label="E-mail" hint="opcional">
          <Input name="email" type="email" defaultValue={v.email ?? undefined} autoComplete="off" />
        </FormField>
        <FormField label="Situação">
          <NativeSelect name="status" defaultValue={v.status ?? "novo"}>
            {CONTACT_STATUS.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Origem">
          <NativeSelect name="source" defaultValue={v.source ?? "manual"}>
            {CONTACT_SOURCE.map((s) => (
              <option key={s} value={s}>
                {SOURCE_LABEL[s]}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </div>
      <FormField label="Observações administrativas" hint="sem informação clínica: o CRM não é prontuário">
        <Textarea name="notes" defaultValue={v.notes ?? undefined} maxLength={2000} />
      </FormField>
    </>
  );
}

export const STATUS_TONE: Record<ContactStatus, Tone> = {
  novo: "in",
  em_atendimento: "wa",
  agendado: "br",
  paciente: "ok",
  inativo: "",
};

export function StatusBadge({ status }: { status: ContactStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;
}
