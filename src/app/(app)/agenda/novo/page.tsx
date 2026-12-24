import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { contactOptions } from "@/modules/agenda/queries";
import { createAppointment } from "@/modules/agenda/actions";
import { isDay, today } from "@/modules/agenda/schema";
import { AppointmentFields } from "@/modules/agenda/ui/appointment-fields";
import { teamMembers } from "@/modules/atendimento/queries";
import { formatPhone } from "@/modules/crm/schema";
import { Card, CardContent } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { FormField, NativeSelect } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Novo horário" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function NewAppointmentPage({ searchParams }: { searchParams: SP }) {
  const s = await requireOrgSession("agenda:edit");
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? raw[k][0] : raw[k]);
  const day = isDay(one("dia")) ? (one("dia") as string) : today();
  const contactId = one("contato") ?? "";
  const professionalId = one("prof") ?? "";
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
              <AppointmentFields
                team={team}
                v={{ day, time: "09:00", kind: "consulta", duration: 30, professionalId, notes: "", fitIn: false }}
              />
            </Form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
