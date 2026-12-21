import type { Metadata } from "next";
import { requireSuperAdmin } from "@/core/auth/session";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { createOrganization, setOrganizationStatus } from "@/core/organizations/actions";
import { Field, Form } from "@/shared/ui/form";
import { Shell } from "@/shared/ui/shell";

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
      items={[{ href: "/admin", label: "Clínicas" }, ...(s.org ? [{ href: "/painel", label: "Minha clínica" }] : [])]}
      user={s.fullName}
    >
      <h1>Clínicas</h1>
      <div className="card scroll" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th>Clínica</th>
              <th>Plano</th>
              <th>Usuários</th>
              <th>Situação</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {orgs.map((o) => (
              <tr key={o.id}>
                <td>{o.name}</td>
                <td>{o.plan === "start" ? "Start" : "Professional"}</td>
                <td>{o.memberships?.[0]?.count ?? 0}</td>
                <td>
                  <span className={`badge ${o.status === "active" ? "ok" : "er"}`}>
                    {o.status === "active" ? "Ativa" : "Suspensa"}
                  </span>
                </td>
                <td style={{ textAlign: "right" }}>
                  <form action={setOrganizationStatus}>
                    <input type="hidden" name="id" value={o.id} />
                    <input type="hidden" name="status" value={o.status === "active" ? "suspended" : "active"} />
                    <button className={`btn sm ${o.status === "active" ? "danger" : ""}`} type="submit">
                      {o.status === "active" ? "Suspender" : "Reativar"}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
            {orgs.length === 0 && (
              <tr>
                <td colSpan={5} className="mut">
                  Nenhuma clínica ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <section className="card stack" style={{ maxWidth: 480 }}>
        <h2>Nova clínica</h2>
        <Form action={createOrganization} submit="Criar e convidar">
          <Field label="Nome da clínica" name="name" />
          <Field label="Nome do responsável" name="ownerName" />
          <Field label="E-mail do responsável" name="ownerEmail" type="email" autoComplete="off" />
          <label className="field">
            Plano
            <select name="plan" defaultValue="start">
              <option value="start">Start</option>
              <option value="professional">Professional</option>
            </select>
          </label>
        </Form>
      </section>
    </Shell>
  );
}
