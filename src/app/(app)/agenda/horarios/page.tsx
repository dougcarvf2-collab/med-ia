import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { saveProfessionalHours } from "@/modules/agenda/actions";
import { professionalHours } from "@/modules/agenda/queries";
import { HoursFields } from "@/modules/agenda/ui/hours-fields";
import { teamMembers } from "@/modules/atendimento/queries";
import { FilterSelect } from "@/shared/ui/auto-submit";
import { Card, CardContent } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { FormField } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Horários de atendimento" };

export default async function HoursPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await requireOrgSession("team:manage");
  const [{ prof }, team] = await Promise.all([searchParams, teamMembers(s.org.id)]);
  const who = team.find((m) => m.id === prof) ?? team.find((m) => m.id === s.userId) ?? team[0];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader
        title="Horários de atendimento"
        description="Quem tem horário definido só recebe marcação dentro dele. O que já está na agenda não muda."
        back={{ href: "/agenda", label: "Agenda" }}
      />
      {who && (
        <Card>
          <CardContent>
            <form className="max-w-sm">
              <FormField label="Profissional">
                <FilterSelect name="prof" defaultValue={who.id}>
                  {team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </FilterSelect>
              </FormField>
            </form>
            <Form key={who.id} action={saveProfessionalHours} submit="Salvar horários">
              <input type="hidden" name="userId" value={who.id} />
              <HoursFields hours={await professionalHours(s.org.id, who.id)} />
              <p className="text-xs text-muted-foreground">
                Deixe em branco os dias de folga. Com todos os dias em branco, a agenda aceita qualquer hora.
              </p>
            </Form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
