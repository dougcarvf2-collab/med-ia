import { audit } from "@/core/audit";
import { requireOrgSession } from "@/core/auth/session";
import { contactDocument } from "@/core/privacy/export";
import { contactCopy } from "@/core/privacy/queries";

export const dynamic = "force-dynamic";

/** Cópia dos dados do contato, para a clínica entregar a quem pediu. Cada cópia fica registrada. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireOrgSession("privacy:manage");
  const { id } = await params;
  const copy = /^[0-9a-f-]{36}$/i.test(id) ? await contactCopy(s.org, id) : null;
  if (!copy) return new Response("Contato não encontrado.", { status: 404 });
  await audit({ organizationId: s.org.id, actorId: s.userId, action: "contact.exported", entity: "contact", entityId: id });
  return new Response(contactDocument(copy), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename="dados-${id.slice(0, 8)}.html"`,
      "Cache-Control": "no-store",
    },
  });
}
