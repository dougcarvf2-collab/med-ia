import { APPT_KIND, APPT_KIND_LABEL, type ApptKind } from "@/modules/agenda/schema";
import { FormField, Input, NativeSelect } from "@/shared/ui/input";

const DURATIONS = [15, 20, 30, 40, 45, 60, 90];

/** Campos do horário, iguais em criar e editar. O contato fica com cada página. */
export function AppointmentFields({
  v,
  team,
}: {
  v: {
    day: string;
    time: string;
    kind: ApptKind;
    duration: number;
    professionalId: string;
    notes: string;
    fitIn: boolean;
  };
  team: { id: string; name: string }[];
}) {
  const durations = DURATIONS.includes(v.duration) ? DURATIONS : [...DURATIONS, v.duration].sort((a, b) => a - b);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Data">
          <Input name="day" type="date" defaultValue={v.day} required />
        </FormField>
        <FormField label="Hora">
          <Input name="time" type="time" defaultValue={v.time} step={300} required />
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Tipo">
          <NativeSelect name="kind" defaultValue={v.kind}>
            {APPT_KIND.map((k) => (
              <option key={k} value={k}>
                {APPT_KIND_LABEL[k]}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Duração">
          <NativeSelect name="duration" defaultValue={String(v.duration)}>
            {durations.map((m) => (
              <option key={m} value={m}>
                {m} minutos
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </div>
      <FormField label="Profissional">
        <NativeSelect name="professionalId" defaultValue={v.professionalId}>
          <option value="">Sem profissional definido</option>
          {team.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FormField label="Observação administrativa (opcional)">
        <Input name="notes" maxLength={500} defaultValue={v.notes} placeholder="Ex.: convênio, trazer pedido, sala 2" />
      </FormField>
      <label className="flex items-start gap-2.5 text-[13px]">
        <input type="checkbox" name="fitIn" defaultChecked={v.fitIn} className="mt-0.5 size-4 accent-primary" />
        <span>
          <span className="font-medium">Encaixe</span>
          <span className="block text-xs text-muted-foreground">
            Marca mesmo com o horário ocupado ou fora do atendimento do profissional.
          </span>
        </span>
      </label>
      <p className="text-xs text-muted-foreground">Não registre informação clínica aqui. A agenda não é prontuário.</p>
    </>
  );
}
