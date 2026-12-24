import "server-only";
import { createClient } from "@/infrastructure/supabase/server";
import { TZ } from "@/modules/agenda/schema";
import { listLabels } from "@/modules/whatsapp/labels";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import type { ContactCopy } from "./export";

export async function privacySettings(orgId: string) {
  const supabase = await createClient();
  const [{ data: org, error }, { data: pending, error: listError }] = await Promise.all([
    supabase.from("organizations").select("message_retention_months,message_retention_set_at").eq("id", orgId).single(),
    supabase
      .from("contacts")
      .select("id,name,delete_after")
      .eq("organization_id", orgId)
      .not("delete_after", "is", null)
      .order("delete_after")
      .limit(50),
  ]);
  if (error || listError) throw new Error("privacy_settings_failed");
  return {
    months: org.message_retention_months as number | null,
    setAt: org.message_retention_set_at as string | null,
    pending: pending as { id: string; name: string; delete_after: string }[],
  };
}

/** Lê tudo, de mil em mil: cópia pela metade seria uma resposta errada ao pedido da pessoa. */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error("contact_copy_failed");
    rows.push(...(data as T[]));
    if ((data as T[]).length < 1000) return rows;
  }
}

/** Tudo o que a clínica guarda sobre o contato, com a sessão de quem pediu (o RLS limita à clínica). */
export async function contactCopy(org: { id: string; name: string }, id: string): Promise<ContactCopy | null> {
  const db = await createClient();
  const { data: contact, error } = await db
    .from("contacts")
    .select("name,phone,email,status,source,notes,opt_out,created_at")
    .eq("organization_id", org.id)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("contact_copy_failed");
  if (!contact) return null;
  const [tags, labelLinks, labels, appointments, messages, scheduled, events, campaigns] = await Promise.all([
    all<{ tags: { name: string } | null }>((a, b) =>
      db.from("contact_tags").select("tags(name)").eq("contact_id", id).order("tag_id").range(a, b),
    ),
    all<{ label_id: string }>((a, b) =>
      db.from("contact_whatsapp_labels").select("label_id").eq("contact_id", id).order("label_id").range(a, b),
    ),
    listLabels(createAdminClient(), org.id),
    all<ContactCopy["appointments"][number]>((a, b) =>
      db.from("appointments").select("starts_at,duration_min,kind,status,notes").eq("contact_id", id).order("starts_at").order("id").range(a, b),
    ),
    all<ContactCopy["messages"][number]>((a, b) =>
      db
        .from("messages")
        .select("created_at,direction,body,status,conversations!inner(contact_id)")
        .eq("conversations.contact_id", id)
        .neq("direction", "system")
        .order("created_at")
        .order("id")
        .range(a, b),
    ),
    all<ContactCopy["scheduled"][number]>((a, b) =>
      db
        .from("scheduled_messages")
        .select("send_at,body,conversations!inner(contact_id)")
        .eq("conversations.contact_id", id)
        .eq("status", "agendada")
        .order("send_at")
        .order("id")
        .range(a, b),
    ),
    all<ContactCopy["events"][number]>((a, b) =>
      db.from("contact_events").select("created_at,kind,body,meta").eq("contact_id", id).order("created_at").order("id").range(a, b),
    ),
    all<{ processed_at: string | null; campaigns: { name: string } | null }>((a, b) =>
      db
        .from("campaign_recipients")
        .select("processed_at,campaigns(name)")
        .eq("contact_id", id)
        .eq("status", "enviada")
        .order("id")
        .range(a, b),
    ),
  ]);
  const linked = new Set(labelLinks.map((l) => l.label_id));
  return {
    clinic: org.name,
    generatedAt: new Date().toLocaleString("pt-BR", { timeZone: TZ, dateStyle: "short", timeStyle: "short" }),
    contact: contact as ContactCopy["contact"],
    tags: [...tags.flatMap((t) => t.tags?.name ?? []), ...labels.filter((l) => linked.has(l.id)).map((l) => l.name)],
    appointments,
    messages,
    scheduled,
    events,
    campaigns: campaigns.flatMap((c) => (c.campaigns ? { name: c.campaigns.name, sent_at: c.processed_at } : [])),
  };
}
