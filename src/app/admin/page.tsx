import type { Metadata } from "next";
import { requireSuperAdmin } from "@/core/auth/session";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { createOrganization, setOrganizationStatus } from "@/core/organizations/actions";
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

export default async function AdminPage() {
  const s = await requireSuperAdmin();
  const { data } = await createAdminClient()
    .from("organizations")
    .select("id,name,plan,status,created_at, memberships(count)")
    .order("created_at", { ascending: false });
  const orgs = (data ?? []) as unknown as {
    id: string;
    name: string;
    plan: string;
    status: "active" | "suspended";
    memberships: { count: number }[];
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
              <Th>Usuários</Th>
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
                <Td className="tabular-nums">{o.memberships?.[0]?.count ?? 0}</Td>
                <Td>
                  <Badge tone={o.status === "active" ? "ok" : "er"}>
                    {o.status === "active" ? "Ativa" : "Suspensa"}
                  </Badge>
                </Td>
                <Td className="text-right">
                  <form action={setOrganizationStatus}>
                    <input type="hidden" name="id" value={o.id} />
                    <input type="hidden" name="status" value={o.status === "active" ? "suspended" : "active"} />
                    <Button variant={o.status === "active" ? "destructive" : "outline"} size="sm" type="submit">
                      {o.status === "active" ? "Suspender" : "Reativar"}
                    </Button>
                  </form>
                </Td>
              </Tr>
            ))}
            {orgs.length === 0 && (
              <Tr>
                <Td colSpan={5} className="text-muted-foreground">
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
