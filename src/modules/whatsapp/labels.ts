import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { phoneVariants } from "./webhook";

/**
 * Etiquetas do WhatsApp Business e listas do WhatsApp comum, como estão no celular da clínica.
 * Chegam pelo conector do servidor e o MED.IA só lê. As tabelas são só do servidor: confira antes a permissão do usuário.
 */
type Admin = ReturnType<typeof createAdminClient>;

const text = (max: number) => z.string().transform((v) => v.replaceAll("\u0000", "").slice(0, max));

export const labelsInput = z
  .array(
    z.object({
      id: z.string().min(1).max(100),
      name: text(100).pipe(z.string().min(1)),
      unresolved: z.number().int().min(0).default(0),
      people: z.array(z.object({ phone: z.string().regex(/^[1-9]\d{7,14}$/), name: text(120).nullable() })).max(10_000),
    }),
  )
  .max(200);

export async function saveLabels(db: Admin, orgId: string, labels: z.infer<typeof labelsInput>) {
  const { error } = await db.rpc("replace_whatsapp_labels", { p_org: orgId, p_labels: labels });
  if (error) console.error("whatsapp_labels_failed", error.code);
  return !error;
}

export type WhatsAppLabel = { id: string; name: string; people: number; unresolved: number };

export async function listLabels(db: Admin, orgId: string): Promise<WhatsAppLabel[]> {
  const { data, error } = await db
    .from("whatsapp_labels")
    .select("id,name,unresolved,whatsapp_label_people(count)")
    .eq("organization_id", orgId)
    .order("name");
  if (error) throw new Error("labels_list_failed");
  return data.map((l) => ({
    id: l.id,
    name: l.name,
    unresolved: l.unresolved,
    people: (l.whatsapp_label_people as unknown as { count: number }[])[0]?.count ?? 0,
  }));
}

export type LabelPerson = { phone: string; name: string | null };

/** Quem está em alguma destas etiquetas da clínica, uma vez cada: contatos já cadastrados e quem ainda não é. */
export async function peopleInLabels(db: Admin, orgId: string, labelIds: string[]) {
  const people = new Map<string, LabelPerson>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("whatsapp_label_people")
      .select("phone,name,whatsapp_labels!inner(organization_id)")
      .eq("whatsapp_labels.organization_id", orgId)
      .in("label_id", labelIds)
      .order("phone")
      .order("label_id")
      .range(from, from + 999);
    if (error) throw new Error("labels_people_failed");
    // Com e sem o 9 é a mesma pessoa.
    for (const p of data) people.set([...phoneVariants(p.phone)].sort()[0], { phone: p.phone, name: p.name });
    if (data.length < 1000) break;
  }

  const contacts: { id: string; status: string; opt_out: boolean }[] = [];
  const missing: LabelPerson[] = [];
  const all = [...people.values()];
  for (let i = 0; i < all.length; i += 100) {
    const group = all.slice(i, i + 100);
    const { data, error } = await db
      .from("contacts")
      .select("id,phone,status,opt_out")
      .eq("organization_id", orgId)
      .in(
        "phone",
        group.flatMap((p) => phoneVariants(p.phone)),
      );
    if (error) throw new Error("labels_contacts_failed");
    contacts.push(...data);
    const known = new Set(data.map((c) => c.phone as string));
    missing.push(...group.filter((p) => !phoneVariants(p.phone).some((v) => known.has(v))));
  }
  // O cadastro só aceita telefone brasileiro com DDD.
  return { contacts, missing: missing.filter((p) => /^55[1-9]\d{9,10}$/.test(p.phone)) };
}
