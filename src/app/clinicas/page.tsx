import type { Metadata } from "next";
import { requireAlpha } from "@/core/auth/session";
import { createClinic, openClinic } from "@/core/organizations/actions";
import { PLANS } from "@/core/permissions";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { NUMBER_COLS, NumberCell, type ClinicNumber } from "@/modules/whatsapp/number-cell";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Field, Form } from "@/shared/ui/form";
import { PageHeader } from "@/shared/ui/page-parts";
import { Shell } from "@/shared/ui/shell";
import { Table, Td, Th, Tr } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Minhas clínicas" };

/** Clínicas da conta Alpha. Fica fora do layout da clínica para abrir mesmo sem nenhuma ativa. */
export default async function AccountPage() {
  const s = await requireAlpha();
  // A tabela da conexão do WhatsApp é só do servidor: o filtro pela conta vem da sessão.
  const { data, error } = await createAdminClient()
    .from("organizations")
    .select(`id,name,status,memberships(count),${NUMBER_COLS}`)
    .eq("account_id", s.alphaAccount.id)
    .order("name")
    .limit(500);
  if (error) throw new Error("account_clinics_failed");
  const clinics = (data ?? []) as unknown as ({
    id: string;
    name: string;
    status: "active" | "suspended";
    memberships: { count: number }[];
  } & ClinicNumber)[];

  return (
    <Shell
      title={s.alphaAccount.name}
      sections={[
        {
          items: [
            { href: "/clinicas", label: "Minhas clínicas", icon: "shield" },
            ...(s.org ? [{ href: "/painel", label: s.org.name, icon: "home" as const }] : []),
          ],
        },
      ]}
      user={s.fullName}
      subtitle="Alpha"
      badge="Plano Alpha"
    >
      <PageHeader
        title="Minhas clínicas"
        description={`${clinics.length} ${clinics.length === 1 ? "clínica" : "clínicas"} na conta. Cada uma tem o próprio WhatsApp e a própria equipe.`}
      />
      <Card className="overflow-hidden">
        <Table>
          <thead>
            <tr>
              <Th>Clínica</Th>
              <Th>WhatsApp</Th>
              <Th className="hidden md:table-cell">Usuários</Th>
              <Th>
                <span className="sr-only">Ações</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {clinics.map((c) => (
              <Tr key={c.id}>
                <Td>
                  <div className="flex items-center gap-3">
                    <Avatar name={c.name} />
                    <span className="font-medium">{c.name}</span>
                  </div>
                </Td>
                <Td>
                  <NumberCell web={c.web} cloud={c.cloud} />
                </Td>
                <Td className="hidden tabular-nums md:table-cell">
                  {c.memberships?.[0]?.count ?? 0} de {PLANS.alpha.seats}
                </Td>
                <Td className="text-right">
                  {c.status === "active" ? (
                    <form action={openClinic}>
                      <input type="hidden" name="id" value={c.id} />
                      <Button size="sm" type="submit">
                        Abrir
                      </Button>
                    </form>
                  ) : (
                    <Badge tone="er">Suspensa</Badge>
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Card className="w-full max-w-2xl">
        <CardHeader title="Nova clínica" />
        <CardContent>
          <Form action={createClinic} submit="Criar clínica">
            <Field label="Nome da clínica" name="name" />
          </Form>
        </CardContent>
      </Card>
    </Shell>
  );
}
