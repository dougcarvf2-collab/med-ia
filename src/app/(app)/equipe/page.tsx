import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { createClient } from "@/infrastructure/supabase/server";
import { inviteMember, memberAccessLink, removeMember } from "@/core/organizations/actions";
import { PLAN_SEATS, ROLE_LABEL, assignableRoles, can, type Role } from "@/core/permissions";
import { Field, Form } from "@/shared/ui/form";
import { initials } from "@/shared/ui/shell";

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
      <div className="head">
        <div>
          <h1>Equipe</h1>
          <p className="mut">
            {rows.length} de {limit} usuários no plano {s.org.plan === "start" ? "Start" : "Professional"}
          </p>
        </div>
      </div>
      <div className="card flush scroll">
        <table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Papel</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.user_id}>
                <td>
                  <div className="who-cell">
                    <span className="av sm">{initials(m.profiles?.full_name ?? "?")}</span>
                    <span style={{ fontWeight: 600 }}>
                      {m.profiles?.full_name ?? "—"}
                      {m.user_id === s.userId && <span className="mut small"> (você)</span>}
                    </span>
                  </div>
                </td>
                <td>
                  <span className={`badge ${m.role === "attendant" ? "" : "br"}`}>{ROLE_LABEL[m.role]}</span>
                </td>
                <td style={{ textAlign: "right" }}>
                  {manage && m.user_id !== s.userId && assignableRoles(s.role).includes(m.role) && (
                    <div className="member-actions">
                      <Form action={memberAccessLink} submit="Gerar link de acesso" variant="secondary" size="sm">
                        <input type="hidden" name="userId" value={m.user_id} />
                      </Form>
                      <form action={removeMember}>
                        <input type="hidden" name="userId" value={m.user_id} />
                        <button className="btn sm danger" type="submit">
                          Remover
                        </button>
                      </form>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {manage && (
        <section className="card stack" style={{ maxWidth: 560 }}>
          <h2>Convidar pessoa</h2>
          {rows.length >= limit ? (
            <p className="msg err">Limite de usuários do plano atingido.</p>
          ) : (
            <Form action={inviteMember} submit="Convidar">
              <Field label="Nome" name="name" />
              <Field label="E-mail" name="email" type="email" autoComplete="off" />
              <label className="field">
                Papel
                <select name="role" defaultValue="attendant">
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              </label>
            </Form>
          )}
        </section>
      )}
    </>
  );
}
