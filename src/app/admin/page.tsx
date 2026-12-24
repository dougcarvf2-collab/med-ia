import type { Metadata } from "next";
import { requireSuperAdmin } from "@/core/auth/session";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { createOrganization, openClinic, setOrganizationStatus } from "@/core/organizations/actions";
import { formatPhone } from "@/modules/crm/schema";
import { webOnline, type WebConnection } from "@/modules/whatsapp/web";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Field, Form } from "@/shared/ui/form";
import { FormField, NativeSelect } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-parts";
import { Shell } from "@/shared/ui/shell";
import { Table, Td, Th, Tr } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Super Admin" };

/** Cada clínica tem no máximo um WhatsApp; aqui aparece qual é e se está no ar. */
function WhatsAppCell({
  web,
  cloud,
}: {
  web: { phone: string | null; state: WebConnection["state"]; last_seen_at: string | null } | null;
  cloud: { display_phone: string; status: string } | null;
}) {
  const phone = web?.phone ?? (cloud?.status === "active" ? cloud.display_phone : null);
  if (!phone) return <Badge tone="wa">Não conectado</Badge>;
  const on = web?.phone ? webOnline(web) : true;
  return (
    <span className="flex flex-col items-start gap-1">
      <span className="whitespace-nowrap tabular-nums">{formatPhone(phone)}</span>
      <Badge tone={on ? "ok" : "er"}>{on ? "Conectado" : "Fora do ar"}</Badge>
    </span>
  );
}

export default async function AdminPage() {
  const s = await requireSuperAdmin();
  const { data, error } = await createAdminClient()
    .from("organizations")
    .select(
      "id,name,plan,status,created_at,memberships(count),web:whatsapp_web_connections(phone,state,last_seen_at),cloud:whatsapp_accounts(display_phone,status)",
    )
    .order("created_at", { ascending: false });
  if (error) throw new Error("clinics_list_failed");
  const orgs = (data ?? []) as unknown as {
    id: string;
    name: string;
    plan: string;
    status: "active" | "suspended";
    memberships: { count: number }[];
    web: { phone: string | null; state: WebConnection["state"]; last_seen_at: string | null } | null;
    cloud: { display_phone: string; status: string } | null;
  }[];

  return (
    <Shell
      title="MED.IA Admin"
      sections={[
        {
          items: [
            { href: "/admin", label: "Clínicas", icon: "shield" },
            ...(s.org ? [{ href: "/painel", label: "Minha clínica", icon: "home" as const }] : []),
          ],
        },
      ]}
      user={s.fullName}
      subtitle="Super Admin"
      badge="Equipe central"
    >
      <PageHeader
        title="Clínicas"
        description={`${orgs.length} ${orgs.length === 1 ? "clínica" : "clínicas"} · ${
          orgs.filter((o) => o.status === "active").length
        } ativas`}
      />
      <Card className="overflow-hidden">
        <Table>
          <thead>
            <tr>
              <Th>Clínica</Th>
              <Th>Plano</Th>
              <Th>WhatsApp</Th>
              <Th className="hidden md:table-cell">Usuários</Th>
              <Th>Situação</Th>
              <Th>
                <span className="sr-only">Ações</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {orgs.map((o) => (
              <Tr key={o.id}>
                <Td>
                  <div className="flex items-center gap-3">
                    <Avatar name={o.name} />
                    <span className="font-medium">{o.name}</span>
                  </div>
                </Td>
                <Td>{o.plan === "start" ? "Start" : "Professional"}</Td>
                <Td>
                  <WhatsAppCell web={o.web} cloud={o.cloud} />
                </Td>
                <Td className="hidden tabular-nums md:table-cell">{o.memberships?.[0]?.count ?? 0}</Td>
                <Td>
                  <Badge tone={o.status === "active" ? "ok" : "er"}>
                    {o.status === "active" ? "Ativa" : "Suspensa"}
                  </Badge>
                </Td>
                <Td>
                  <div className="flex justify-end gap-2">
                    {o.status === "active" && (
                      <form action={openClinic}>
                        <input type="hidden" name="id" value={o.id} />
                        <Button size="sm" type="submit">
                          Abrir
                        </Button>
                      </form>
                    )}
                    <form action={setOrganizationStatus}>
                      <input type="hidden" name="id" value={o.id} />
                      <input type="hidden" name="status" value={o.status === "active" ? "suspended" : "active"} />
                      <Button variant={o.status === "active" ? "destructive" : "outline"} size="sm" type="submit">
                        {o.status === "active" ? "Suspender" : "Reativar"}
                      </Button>
                    </form>
                  </div>
                </Td>
              </Tr>
            ))}
            {orgs.length === 0 && (
              <Tr>
                <Td colSpan={6} className="text-muted-foreground">
                  Nenhuma clínica ainda.
                </Td>
              </Tr>
            )}
          </tbody>
        </Table>
      </Card>
      <Card className="w-full max-w-2xl">
        <CardHeader title="Nova clínica" />
        <CardContent>
          <Form action={createOrganization} submit="Criar e convidar">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome da clínica" name="name" />
              <FormField label="Plano">
                <NativeSelect name="plan" defaultValue="start">
                  <option value="start">Start</option>
                  <option value="professional">Professional</option>
                </NativeSelect>
              </FormField>
              <Field label="Nome do responsável" name="ownerName" />
              <Field label="E-mail do responsável" name="ownerEmail" type="email" autoComplete="off" />
            </div>
          </Form>
        </CardContent>
      </Card>
    </Shell>
  );
}
