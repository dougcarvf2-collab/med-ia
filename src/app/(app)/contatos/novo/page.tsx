import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { createContact } from "@/modules/crm/actions";
import { ContactFields } from "@/modules/crm/ui/contact-fields";
import { Form } from "@/shared/ui/form";
import { Icon } from "@/shared/ui/icons";

export const metadata: Metadata = { title: "Novo contato" };

export default async function NewContactPage() {
  await requireOrgSession("crm:edit");
  return (
    <>
      <div>
        <Link href="/contatos" className="back">
          <Icon name="left" size={16} /> Contatos
        </Link>
        <h1 style={{ marginTop: 6 }}>Novo contato</h1>
        <p className="mut" style={{ marginTop: 4 }}>
          Só dados de relacionamento. Informações clínicas ficam no prontuário, fora do MED.IA.
        </p>
      </div>
      <section className="card" style={{ maxWidth: 760 }}>
        <Form action={createContact} submit="Salvar contato">
          <ContactFields />
        </Form>
      </section>
    </>
  );
}
