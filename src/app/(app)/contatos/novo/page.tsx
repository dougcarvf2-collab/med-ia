import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { createContact } from "@/modules/crm/actions";
import { ContactFields } from "@/modules/crm/ui/contact-fields";
import { Form } from "@/shared/ui/form";

export const metadata: Metadata = { title: "Novo contato" };

export default async function NewContactPage() {
  await requireOrgSession("crm:edit");
  return (
    <>
      <div>
        <Link href="/contatos" className="mut" style={{ fontSize: 13 }}>
          ← Contatos
        </Link>
        <h1 style={{ marginTop: 4 }}>Novo contato</h1>
      </div>
      <section className="card" style={{ maxWidth: 720 }}>
        <Form action={createContact} submit="Salvar contato">
          <ContactFields />
        </Form>
      </section>
    </>
  );
}
