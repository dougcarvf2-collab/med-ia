import "server-only";
import { createClient } from "@/infrastructure/supabase/server";
import { BOARD_LIMIT, PAGE_SIZE, searchTerm, whatsappLabelId, type BoardFilters, type ContactStatus, type ListFilters } from "./schema";

export type Tag = { id: string; name: string; color: string };
export type ContactRow = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  status: ContactStatus;
  created_at: string;
  tags: Tag[];
  /** Etiquetas do WhatsApp do celular (os nomes vêm de listLabels). */
  labelIds: string[];
};
type Links = { contact_tags: { tag_id: string }[] | null; contact_whatsapp_labels: { label_id: string }[] | null };

/** Etiquetas do contato e, quando há filtro, o vínculo que limita a lista. */
function tagJoins(tag: string | undefined) {
  const own = tag && !whatsappLabelId(tag) ? "contact_tags!inner(tag_id)" : "contact_tags(tag_id)";
  const wa = whatsappLabelId(tag) ? ",filtro:contact_whatsapp_labels!inner(label_id)" : "";
  return `${own},contact_whatsapp_labels(label_id)${wa}`;
}
const tagFilter = (tag: string): [string, string] =>
  whatsappLabelId(tag) ? ["filtro.label_id", whatsappLabelId(tag)!] : ["contact_tags.tag_id", tag];
export type ContactEvent = {
  id: number;
  kind: "created" | "updated" | "status_changed" | "tag_added" | "tag_removed" | "note";
  body: string | null;
  meta: Record<string, unknown>;
  created_at: string;
  actor: string | null;
};

/** Lista paginada. O RLS já limita à clínica; o filtro por organização deixa a consulta usar o índice. */
export async function listContacts(orgId: string, f: ListFilters) {
  const supabase = await createClient();
  let query = supabase
    .from("contacts")
    .select(`id,name,phone,email,status,created_at,${tagJoins(f.tag)}`, { count: "exact" })
    .eq("organization_id", orgId)
    .order("created_at", { ascending: false })
    .range((f.page - 1) * PAGE_SIZE, f.page * PAGE_SIZE - 1);
  if (f.status) query = query.eq("status", f.status);
  if (f.tag) query = query.eq(...tagFilter(f.tag));
  const term = searchTerm(f.q);
  if (term) {
    const digits = term.replace(/\D/g, "");
    query =
      digits.length >= 4 ? query.or(`name.ilike.%${term}%,phone.like.%${digits}%`) : query.ilike("name", `%${term}%`);
  }

  const [{ data, count, error }, tags] = await Promise.all([query, listTags(orgId)]);
  if (error) throw new Error("contacts_list_failed");
  const byId = new Map(tags.map((t) => [t.id, t]));
  const rows = ((data ?? []) as unknown as (Omit<ContactRow, "tags" | "labelIds"> & Links)[]).map(
    (c): ContactRow => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email,
      status: c.status,
      created_at: c.created_at,
      tags: (c.contact_tags ?? []).map((l) => byId.get(l.tag_id)).filter((t): t is Tag => !!t),
      labelIds: (c.contact_whatsapp_labels ?? []).map((l) => l.label_id),
    }),
  );
  // Com filtro por etiqueta, o join interno traz só a etiqueta filtrada; busca as demais dos contatos da página.
  if (f.tag && !whatsappLabelId(f.tag) && rows.length) {
    const { data: all } = await supabase
      .from("contact_tags")
      .select("contact_id,tag_id")
      .in(
        "contact_id",
        rows.map((r) => r.id),
      );
    const map = new Map<string, Tag[]>();
    (all ?? []).forEach((l) => {
      const t = byId.get(l.tag_id);
      if (t) map.set(l.contact_id, [...(map.get(l.contact_id) ?? []), t]);
    });
    rows.forEach((r) => (r.tags = map.get(r.id) ?? []));
  }
  return { rows, total: count ?? 0, tags };
}

export async function listTags(orgId: string): Promise<Tag[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("tags").select("id,name,color").eq("organization_id", orgId).order("name");
  return data ?? [];
}

export async function getContact(orgId: string, id: string) {
  const supabase = await createClient();
  const [{ data: contact }, { data: links }, { data: events }, { data: labels }] = await Promise.all([
    supabase
      .from("contacts")
      .select("id,name,phone,email,status,source,notes,opt_out,created_at,updated_at")
      .eq("organization_id", orgId)
      .eq("id", id)
      .maybeSingle(),
    supabase.from("contact_tags").select("tags(id,name,color)").eq("contact_id", id),
    supabase
      .from("contact_events")
      .select("id,kind,body,meta,created_at,actor_id")
      .eq("contact_id", id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(50),
    supabase.from("contact_whatsapp_labels").select("label_id").eq("contact_id", id),
  ]);
  if (!contact) return null;

  const actorIds = [...new Set((events ?? []).map((e) => e.actor_id).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (actorIds.length) {
    const { data: people } = await supabase.from("profiles").select("id,full_name").in("id", actorIds);
    (people ?? []).forEach((p) => names.set(p.id, p.full_name ?? ""));
  }

  return {
    contact,
    tags: ((links ?? []) as unknown as { tags: Tag | null }[]).map((l) => l.tags).filter((t): t is Tag => !!t),
    labelIds: (labels ?? []).map((l) => l.label_id as string),
    events: (events ?? []).map(
      (e): ContactEvent => ({
        id: e.id,
        kind: e.kind,
        body: e.body,
        meta: (e.meta ?? {}) as Record<string, unknown>,
        created_at: e.created_at,
        actor: e.actor_id ? (names.get(e.actor_id) ?? null) : null,
      }),
    ),
  };
}

/** Números do painel: total, novos nos últimos 7 dias e por situação. */
export async function contactStats(orgId: string) {
  const supabase = await createClient();
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const head = { count: "exact" as const, head: true };
  const [total, recent, ...byStatus] = await Promise.all([
    supabase.from("contacts").select("id", head).eq("organization_id", orgId),
    supabase.from("contacts").select("id", head).eq("organization_id", orgId).neq("source", "agenda").gte("created_at", since),
    ...(["novo", "em_atendimento", "agendado", "paciente", "inativo"] as const).map((s) =>
      supabase.from("contacts").select("id", head).eq("organization_id", orgId).eq("status", s),
    ),
  ]);
  return {
    total: total.count ?? 0,
    recent: recent.count ?? 0,
    novo: byStatus[0].count ?? 0,
    em_atendimento: byStatus[1].count ?? 0,
    agendado: byStatus[2].count ?? 0,
    paciente: byStatus[3].count ?? 0,
    inativo: byStatus[4].count ?? 0,
  };
}

/** Últimos contatos cadastrados, para o painel. */
export async function recentContacts(orgId: string, limit = 6) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("contacts")
    .select("id,name,phone,status,created_at")
    .eq("organization_id", orgId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as Pick<ContactRow, "id" | "name" | "phone" | "status" | "created_at">[];
}

export type BoardCard = Pick<ContactRow, "id" | "name" | "phone" | "status" | "tags"> & {
  source: string;
  updated_at: string;
};

/** Contatos do quadro (todas as situações), com filtros por busca, etiqueta e origem. */
export async function listBoard(orgId: string, f: BoardFilters) {
  const supabase = await createClient();
  let query = supabase
    .from("contacts")
    .select(`id,name,phone,status,source,updated_at,${tagJoins(f.tag)}`)
    .eq("organization_id", orgId)
    .order("updated_at", { ascending: false })
    .limit(BOARD_LIMIT + 1);
  if (f.tag) query = query.eq(...tagFilter(f.tag));
  if (f.source) query = query.eq("source", f.source);
  // Quem só está na agenda do celular e nunca conversou aparece ao filtrar, para não lotar a coluna "Novo".
  else if (!f.tag && !f.q) query = query.neq("source", "agenda");
  const term = searchTerm(f.q);
  if (term) {
    const digits = term.replace(/\D/g, "");
    query =
      digits.length >= 4 ? query.or(`name.ilike.%${term}%,phone.like.%${digits}%`) : query.ilike("name", `%${term}%`);
  }
  const [{ data, error }, tags] = await Promise.all([query, listTags(orgId)]);
  if (error) throw new Error("board_list_failed");
  const byId = new Map(tags.map((t) => [t.id, t]));
  const rows = ((data ?? []) as unknown as (Omit<BoardCard, "tags"> & Links)[]).slice(0, BOARD_LIMIT);
  const cards: BoardCard[] = rows.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    status: c.status,
    source: c.source,
    updated_at: c.updated_at,
    tags: (c.contact_tags ?? [])
      .map((l) => byId.get(l.tag_id))
      .filter((t): t is Tag => !!t),
  }));
  // Com filtro por etiqueta, o join interno traz só a filtrada: busca as demais.
  if (f.tag && !whatsappLabelId(f.tag) && cards.length) {
    const { data: all } = await supabase
      .from("contact_tags")
      .select("contact_id,tag_id")
      .in(
        "contact_id",
        cards.map((r) => r.id),
      );
    const map = new Map<string, Tag[]>();
    (all ?? []).forEach((l) => {
      const t = byId.get(l.tag_id);
      if (t) map.set(l.contact_id, [...(map.get(l.contact_id) ?? []), t]);
    });
    cards.forEach((r) => (r.tags = map.get(r.id) ?? []));
  }
  return { cards, tags, truncated: (data ?? []).length > BOARD_LIMIT };
}
