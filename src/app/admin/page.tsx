import type { Metadata } from "next";
import Link from "next/link";
import { isMfaRequired } from "@/core/auth/mfa";
import { requireMaster } from "@/core/auth/session";
import { changePlan, createClinic, createOrganization, setMfaRequired } from "@/core/organizations/actions";
import { PLANS, PLAN_KEYS, type Plan } from "@/core/permissions";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { createClient } from "@/infrastructure/supabase/server";
import { NUMBER_COLS, NumberCell, type ClinicNumber } from "@/modules/whatsapp/number-cell";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { buttonVariants } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Field, Form } from "@/shared/ui/form";
import { FormField, Input, NativeSelect } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-parts";
import { Table, Td, Th, Tr } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Contas e clínicas" };

type Account = {
  id: string;
  name: string;
  plan: Plan;
  organizations: ({ id: string; name: string; status: "active" | "suspended"; memberships: { count: number }[] } & ClinicNumber)[];
};

export default async function MasterPage() {
  await requireMaster();
  const [{ data, error }, mfaRequired] = await Promise.all([
    createAdminClient()
      .from("accounts")
      .select(`id,name,plan,organizations(id,name,status,memberships(count),${NUMBER_COLS})`)
      .order("created_at", { ascending: false })
      .order("name", { referencedTable: "organizations" }),
    createClient().then(isMfaRequired),
  ]);
  if (error) throw new Error("accounts_list_failed");
  const accounts = (data ?? []) as unknown as Account[];
  const clinics = accounts.flatMap((a) => a.organizations);
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  return (
    <>
      <PageHeader
        title="Contas e clínicas"
        description={`${count(accounts.length, "conta", "contas")} · ${count(
          clinics.filter((c) => c.status === "active").length,
          "clínica ativa",
          "clínicas ativas",
        )}`}
      />
      {accounts.map((a) => (
        <Card key={a.id} className="overflow-hidden">
          <CardHeader
            title={a.name}
            className="pb-5"
            action={<Badge tone={a.plan === "start" ? "" : "br"}>Plano {PLANS[a.plan].label}</Badge>}
          />
          <Table className="border-t">
            <thead>
              <tr>
                <Th>Clínica</Th>
                <Th>WhatsApp</Th>
                <Th className="hidden md:table-cell">Usuários</Th>
                <Th>Situação</Th>
                <Th>
                  <span className="sr-only">Ações</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {a.organizations.map((o) => (
                <Tr key={o.id}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <Avatar name={o.name} />
                      <span className="font-medium">{o.name}</span>
                    </div>
                  </Td>
                  <Td>
                    <NumberCell web={o.web} cloud={o.cloud} />
                  </Td>
                  <Td className="hidden tabular-nums md:table-cell">
                    {o.memberships?.[0]?.count ?? 0} de {PLANS[a.plan].seats}
                  </Td>
                  <Td>
                    <Badge tone={o.status === "active" ? "ok" : "er"}>
                      {o.status === "active" ? "Ativa" : "Suspensa"}
                    </Badge>
                  </Td>
                  <Td className="text-right">
                    <Link href={`/admin/clinicas/${o.id}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
                      Gerenciar
                    </Link>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <CardContent className="grid gap-5 border-t pt-5 md:grid-cols-2">
            <Form action={changePlan} submit="Mudar plano" variant="secondary" size="sm">
              <input type="hidden" name="account" value={a.id} />
              <FormField label="Plano da conta">
                <NativeSelect key={a.plan} name="plan" defaultValue={a.plan}>
                  {PLAN_KEYS.map((p) => (
                    <option key={p} value={p}>
                      {PLANS[p].label}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
            </Form>
            {a.plan === "alpha" && (
              <Form action={createClinic} submit="Criar clínica" variant="secondary" size="sm">
                <input type="hidden" name="account" value={a.id} />
                <FormField label="Nova clínica nesta conta">
                  <Input name="name" maxLength={120} autoComplete="off" placeholder="Nome da clínica" />
                </FormField>
              </Form>
            )}
          </CardContent>
        </Card>
      ))}
      {accounts.length === 0 && <p className="text-muted-foreground">Nenhuma conta ainda.</p>}
      <Card className="w-full max-w-2xl">
        <CardHeader title="Nova conta" description="Cria a conta com a primeira clínica e convida o responsável." />
        <CardContent>
          <Form action={createOrganization} submit="Criar e convidar">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome da clínica" name="name" />
              <FormField label="Plano">
                <NativeSelect name="plan" defaultValue="start">
                  {PLAN_KEYS.map((p) => (
                    <option key={p} value={p}>
                      {PLANS[p].label}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
              <Field label="Nome do responsável" name="ownerName" />
              <Field label="E-mail do responsável" name="ownerEmail" type="email" autoComplete="off" />
            </div>
          </Form>
        </CardContent>
      </Card>
      <Card className="w-full max-w-2xl">
        <CardHeader
          title="Código do celular no login"
          description="Ligado, admin master, Alpha e responsáveis só entram com um aplicativo como o Microsoft Authenticator. Desligado, cada pessoa decide em Segurança do acesso."
        />
        <CardContent>
          <Form action={setMfaRequired} submit="Salvar" variant="secondary" size="sm">
            <label className="flex items-center gap-2.5 font-medium">
              <input type="checkbox" name="required" defaultChecked={mfaRequired} key={String(mfaRequired)} className="size-4 accent-primary" />
              Exigir o código de quem administra
            </label>
          </Form>
        </CardContent>
      </Card>
    </>
  );
}
