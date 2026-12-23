import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { createClient } from "@/infrastructure/supabase/server";
import { inviteMember, memberAccessLink, removeMember } from "@/core/organizations/actions";
import { PLAN_SEATS, ROLE_LABEL, assignableRoles, can, type Role } from "@/core/permissions";
import { Alert } from "@/shared/ui/alert";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Field, Form } from "@/shared/ui/form";
import { FormField, NativeSelect } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-parts";
import { Table, Td, Th, Tr } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Equipe" };

export default async function TeamPage() {
  const s = await requireOrgSession("team:view");
  const supabase = await createClient();
  const { data: members } = await supabase
    .from("memberships")
    .select("user_id, role, profiles(full_name)")
    .eq("organization_id", s.org.id)
    .order("created_at");

  const rows = (members ?? []) as unknown as {
    user_id: string;
    role: Role;
    profiles: { full_name: string | null } | null;
  }[];
  const limit = PLAN_SEATS[s.org.plan];
  const manage = can(s.role, "team:manage");
  const roles = assignableRoles(s.role);

  return (
    <>
      <PageHeader
        title="Equipe"
        description={`${rows.length} de ${limit} usuários no plano ${s.org.plan === "start" ? "Start" : "Professional"}`}
      />
      <Card className="overflow-hidden">
        <Table>
          <thead>
            <tr>
              <Th>Nome</Th>
              <Th>Papel</Th>
              <Th>
                <span className="sr-only">Ações</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <Tr key={m.user_id}>
                <Td>
                  <div className="flex items-center gap-3">
                    <Avatar name={m.profiles?.full_name ?? "?"} />
                    <span className="font-medium">
                      {m.profiles?.full_name ?? "—"}
                      {m.user_id === s.userId && <span className="text-xs text-muted-foreground"> (você)</span>}
                    </span>
                  </div>
                </Td>
                <Td>
                  <Badge tone={m.role === "attendant" ? "" : "br"}>{ROLE_LABEL[m.role]}</Badge>
                </Td>
                <Td>
                  {manage && m.user_id !== s.userId && assignableRoles(s.role).includes(m.role) && (
                    <div className="flex flex-wrap items-start justify-end gap-2">
                      <Form
                        action={memberAccessLink}
                        submit="Gerar link de acesso"
                        variant="secondary"
                        size="sm"
                        className="flex max-w-96 flex-col gap-2"
                      >
                        <input type="hidden" name="userId" value={m.user_id} />
                      </Form>
                      <form action={removeMember}>
                        <input type="hidden" name="userId" value={m.user_id} />
                        <Button variant="destructive" size="sm" type="submit">
                          Remover
                        </Button>
                      </form>
                    </div>
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {manage && (
        <Card className="w-full max-w-2xl">
          <CardHeader title="Convidar pessoa" />
          <CardContent>
            {rows.length >= limit ? (
              <Alert role="status" tone="err">
                Limite de usuários do plano atingido.
              </Alert>
            ) : (
              <Form action={inviteMember} submit="Convidar">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nome" name="name" />
                  <Field label="E-mail" name="email" type="email" autoComplete="off" />
                  <FormField label="Papel">
                    <NativeSelect name="role" defaultValue="attendant">
                      {roles.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </NativeSelect>
                  </FormField>
                </div>
              </Form>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
