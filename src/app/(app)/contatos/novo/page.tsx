import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { createContact } from "@/modules/crm/actions";
import { ContactFields } from "@/modules/crm/ui/contact-fields";
import { Card, CardContent } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Novo contato" };

export default async function NewContactPage() {
  await requireOrgSession("crm:edit");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader
        title="Novo contato"
        description="Só dados de relacionamento. Informações clínicas ficam no prontuário, fora do MED.IA."
        back={{ href: "/contatos", label: "Contatos" }}
      />
      <Card>
        <CardContent>
          <Form action={createContact} submit="Salvar contato">
            <ContactFields />
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
