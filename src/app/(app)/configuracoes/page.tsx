import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { renameOrganization } from "@/core/organizations/actions";
import { Field, Form } from "@/shared/ui/form";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const s = await requireOrgSession("settings:edit");
  return (
    <>
      <div>
        <h1>Configurações</h1>
        <p className="mut" style={{ marginTop: 4 }}>
          Dados da clínica. Conexão do WhatsApp e horários chegam na Etapa 06.
        </p>
      </div>
      <section className="card stack" style={{ maxWidth: 560 }}>
        <h2>Clínica</h2>
        <p className="mut small">
          Plano {s.org.plan === "start" ? "Start" : "Professional"}. Para mudar de plano, fale com a equipe MED.IA.
        </p>
        <Form action={renameOrganization} submit="Salvar">
          <Field label="Nome da clínica" name="name" defaultValue={s.org.name} />
        </Form>
      </section>
    </>
  );
}
