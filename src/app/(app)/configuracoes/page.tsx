import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { renameOrganization } from "@/core/organizations/actions";
import { Field, Form } from "@/shared/ui/form";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const s = await requireOrgSession("settings:edit");
  return (
    <>
      <h1>Configurações</h1>
      <section className="card stack" style={{ maxWidth: 480 }}>
        <h2>Clínica</h2>
        <Form action={renameOrganization} submit="Salvar">
          <Field label="Nome da clínica" name="name" defaultValue={s.org.name} />
        </Form>
      </section>
    </>
  );
}
