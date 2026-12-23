import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { contactOptions } from "@/modules/agenda/queries";
import { createAppointment } from "@/modules/agenda/actions";
import { APPT_KIND, APPT_KIND_LABEL, isDay, today } from "@/modules/agenda/schema";
import { teamMembers } from "@/modules/atendimento/queries";
import { formatPhone } from "@/modules/crm/schema";
import { Card, CardContent } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { FormField, Input, NativeSelect } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Novo horário" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function NewAppointmentPage({ searchParams }: { searchParams: SP }) {
  const s = await requireOrgSession("agenda:edit");
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? raw[k][0] : raw[k]);
  const day = isDay(one("dia")) ? (one("dia") as string) : today();
  const contactId = one("contato") ?? "";
  const [contacts, team] = await Promise.all([contactOptions(s.org.id), teamMembers(s.org.id)]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <PageHeader title="Novo horário" back={{ href: `/agenda?dia=${day}`, label: "Agenda" }} />
      <Card>
        <CardContent>
          {contacts.length === 0 ? (
            <p className="text-muted-foreground">
              Cadastre um contato antes de marcar o horário.{" "}
              <Link href="/contatos/novo" className="font-medium text-primary hover:underline">
                Novo contato
              </Link>
            </p>
          ) : (
            <Form action={createAppointment} submit="Salvar horário">
              <FormField label="Contato">
                <NativeSelect name="contactId" defaultValue={contactId} required>
                  <option value="">Escolha o contato</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {formatPhone(c.phone)}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Data">
                  <Input name="day" type="date" defaultValue={day} required />
                </FormField>
                <FormField label="Hora">
                  <Input name="time" type="time" defaultValue="09:00" step={300} required />
                </FormField>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Tipo">
                  <NativeSelect name="kind" defaultValue="consulta">
                    {APPT_KIND.map((k) => (
                      <option key={k} value={k}>
                        {APPT_KIND_LABEL[k]}
                      </option>
                    ))}
                  </NativeSelect>
                </FormField>
                <FormField label="Duração">
                  <NativeSelect name="duration" defaultValue="30">
                    {[15, 20, 30, 40, 45, 60, 90].map((m) => (
                      <option key={m} value={m}>
                        {m} minutos
                      </option>
                    ))}
                  </NativeSelect>
                </FormField>
              </div>
              <FormField label="Profissional">
                <NativeSelect name="professionalId" defaultValue="">
                  <option value="">Sem profissional definido</option>
                  {team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
              <FormField label="Observação administrativa (opcional)">
                <Input name="notes" maxLength={500} placeholder="Ex.: convênio, trazer pedido, sala 2" />
              </FormField>
              <p className="text-xs text-muted-foreground">
                Não registre informação clínica aqui. A agenda não é prontuário.
              </p>
            </Form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
