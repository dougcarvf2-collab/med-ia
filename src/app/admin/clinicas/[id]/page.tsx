import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMaster } from "@/core/auth/session";
import { enterClinic, resetMemberMfa, setMemberRole, setOrganizationStatus } from "@/core/organizations/actions";
import { withMfa } from "@/core/organizations/queries";
import { PLANS, ROLE_LABEL, type Plan, type Role } from "@/core/permissions";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { FormField, Input, NativeSelect } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Gerenciar clínica" };

export default async function MasterClinicPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireMaster();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const [{ data: clinic, error }, { data: members, error: teamError }] = await Promise.all([
    db.from("organizations").select("id,name,status,account_id,accounts(plan)").eq("id", id).maybeSingle(),
    db.from("memberships").select("user_id,role").eq("organization_id", id).order("created_at"),
  ]);
  if (error || teamError) throw new Error("clinic_failed");
  if (!clinic) notFound();
  const ids = members.map((m) => m.user_id);
  const [{ data: people }, { data: alphas }, protectedIds] = await Promise.all([
    db.from("profiles").select("id,full_name").in("id", ids),
    db.from("account_members").select("user_id").eq("account_id", clinic.account_id),
    withMfa(ids.filter((u) => u !== s.userId)),
  ]);
  const names = new Map((people ?? []).map((p) => [p.id, p.full_name as string | null]));
  const alphaIds = new Set((alphas ?? []).map((a) => a.user_id));
  const plan = (clinic.accounts as unknown as { plan: Plan }).plan;
  const active = clinic.status === "active";
  const roles = [
    ...(plan === "alpha" ? [["alpha", "Alpha (todas as clínicas da conta)"]] : []),
    ["owner", ROLE_LABEL.owner],
    ["doctor", ROLE_LABEL.doctor],
    ["attendant", ROLE_LABEL.attendant],
  ];

  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <PageHeader
        title={clinic.name}
        description={`Plano ${PLANS[plan].label} · ${active ? "Ativa" : "Suspensa"}`}
        back={{ href: "/admin", label: "Contas e clínicas" }}
      />
      {active && (
        <Card>
          <CardHeader
            title="Abrir a clínica"
            description="O acesso vale por 8 horas. A clínica vê a data e o motivo em Configurações."
          />
          <CardContent>
            <Form action={enterClinic} submit="Abrir clínica">
              <input type="hidden" name="id" value={clinic.id} />
              <FormField label="Motivo do acesso">
                <Input name="reason" maxLength={300} autoComplete="off" placeholder="Ex.: suporte pedido para conectar o WhatsApp" />
              </FormField>
            </Form>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader title="Equipe" description={`${members.length} de ${PLANS[plan].seats} usuários`} />
        <CardContent>
          <ul className="flex flex-col divide-y">
            {members.map((m) => {
              const role = m.role as Role;
              const isAlpha = plan === "alpha" && alphaIds.has(m.user_id);
              const name = names.get(m.user_id) ?? "Sem nome";
              return (
                <li key={m.user_id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={name} />
                    <span className="min-w-0 truncate font-medium">{name}</span>
                    <Badge tone={role === "attendant" ? "" : "br"}>{isAlpha ? "Alpha" : ROLE_LABEL[role]}</Badge>
                  </div>
                  <Form
                    action={setMemberRole}
                    submit="Salvar"
                    variant="secondary"
                    size="sm"
                    className="flex w-full flex-col gap-2 sm:w-72"
                  >
                    <input type="hidden" name="org" value={clinic.id} />
                    <input type="hidden" name="user" value={m.user_id} />
                    <NativeSelect
                      key={`${role}-${isAlpha}`}
                      name="role"
                      defaultValue={isAlpha ? "alpha" : role === "admin" ? "" : role}
                      aria-label={`Papel de ${name}`}
                    >
                      {role === "admin" && <option value="">Escolha o novo papel</option>}
                      {roles.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </NativeSelect>
                  </Form>
                  {protectedIds.has(m.user_id) && (
                    <Form
                      action={resetMemberMfa}
                      submit="Tirar código do login"
                      variant="secondary"
                      size="sm"
                      className="flex flex-col gap-2 sm:max-w-44"
                    >
                      <input type="hidden" name="org" value={clinic.id} />
                      <input type="hidden" name="userId" value={m.user_id} />
                    </Form>
                  )}
                </li>
              );
            })}
            {members.length === 0 && (
              <li className="text-muted-foreground">Ninguém na equipe. O Alpha da conta administra a clínica.</li>
            )}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader
          title={active ? "Suspender clínica" : "Reativar clínica"}
          description={
            active ? "A equipe perde o acesso até a clínica ser reativada. Nada é apagado." : "A equipe volta a ter acesso."
          }
        />
        <CardContent>
          <Form action={setOrganizationStatus} submit={active ? "Suspender" : "Reativar"} variant="secondary" size="sm">
            <input type="hidden" name="id" value={clinic.id} />
            <input type="hidden" name="status" value={active ? "suspended" : "active"} />
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
