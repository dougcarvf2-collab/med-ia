import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgSession } from "@/core/auth/session";
import { updateAppointment } from "@/modules/agenda/actions";
import { getAppointment } from "@/modules/agenda/queries";
import { APPT_STATUS_LABEL, APPT_STATUS_TONE, dayOf, timeOf } from "@/modules/agenda/schema";
import { AppointmentFields } from "@/modules/agenda/ui/appointment-fields";
import { teamMembers } from "@/modules/atendimento/queries";
import { formatPhone } from "@/modules/crm/schema";
import { Badge, type Tone } from "@/shared/ui/badge";
import { Card, CardContent } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Editar horário" };

export default async function EditAppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireOrgSession("agenda:edit");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [a, team] = await Promise.all([getAppointment(s.org.id, id), teamMembers(s.org.id)]);
  if (!a) notFound();
  const day = dayOf(a.starts_at);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <PageHeader title="Editar horário" back={{ href: `/agenda?dia=${day}`, label: "Agenda" }} />
      <Card>
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div className="flex min-w-0 flex-col">
              <Link href={`/contatos/${a.contact.id}`} className="truncate font-medium hover:text-primary">
                {a.contact.name}
              </Link>
              <span className="text-[13px] text-muted-foreground tabular-nums">{formatPhone(a.contact.phone)}</span>
            </div>
            <Badge tone={APPT_STATUS_TONE[a.status] as Tone}>{APPT_STATUS_LABEL[a.status]}</Badge>
          </div>
          <Form action={updateAppointment} submit="Salvar horário">
            <input type="hidden" name="id" value={a.id} />
            <input type="hidden" name="contactId" value={a.contact.id} />
            <AppointmentFields
              team={team}
              v={{
                day,
                time: timeOf(a.starts_at),
                kind: a.kind,
                duration: a.duration_min,
                professionalId: a.professional_id ?? "",
                notes: a.notes ?? "",
                fitIn: a.fit_in,
              }}
            />
            <p className="text-xs text-muted-foreground">
              Ao mudar o dia ou a hora, o horário volta para &quot;Aguardando confirmação&quot;.
            </p>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
