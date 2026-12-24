import "server-only";
import { createClient } from "@/infrastructure/supabase/server";

export const TABS = ["pendentes", "minhas", "todas", "concluidas"] as const;
export type Tab = (typeof TABS)[number];
export const TAB_LABEL: Record<Tab, string> = {
  pendentes: "Pendentes",
  minhas: "Minhas",
  todas: "Todas",
  concluidas: "Concluídas",
};

export type ConversationRow = {
  id: string;
  status: "open" | "closed";
  assignee_id: string | null;
  last_message_at: string;
  last_inbound_at: string | null;
  last_preview: string | null;
  unread_count: number;
  contact: { id: string; name: string; phone: string };
};

const COLS =
  "id,status,assignee_id,last_message_at,last_inbound_at,last_preview,unread_count,contact:contacts!inner(id,name,phone)";

export const PAGE = 60;

export async function listConversations(
  orgId: string,
  userId: string,
  tab: Tab,
  q: string,
  limit = PAGE,
  /** Etiqueta do WhatsApp. */
  label: string | null = null,
) {
  const supabase = await createClient();
  let query = supabase
    .from("conversations")
    .select(label ? COLS.replace("phone)", "phone,contact_whatsapp_labels!inner(label_id))") : COLS)
    .eq("organization_id", orgId)
    .order("last_message_at", { ascending: false })
    .limit(limit);
  if (tab === "concluidas") query = query.eq("status", "closed");
  else query = query.eq("status", "open");
  if (tab === "pendentes") query = query.is("assignee_id", null);
  if (tab === "minhas") query = query.eq("assignee_id", userId);
  const term = q.replace(/[%_*,().\\]/g, " ").trim();
  if (term) query = query.ilike("contacts.name", `%${term}%`);
  if (label) query = query.eq("contacts.contact_whatsapp_labels.label_id", label);
  const { data, error } = await query;
  if (error) throw new Error("conversations_list_failed");
  return (data ?? []) as unknown as ConversationRow[];
}

export async function inboxCounts(orgId: string, userId: string) {
  const supabase = await createClient();
  const head = { count: "exact" as const, head: true };
  const base = () =>
    supabase.from("conversations").select("id", head).eq("organization_id", orgId).eq("status", "open");
  const [p, m, t] = await Promise.all([base().is("assignee_id", null), base().eq("assignee_id", userId), base()]);
  return { pendentes: p.count ?? 0, minhas: m.count ?? 0, todas: t.count ?? 0 };
}

export type MessageRow = {
  id: number;
  direction: "in" | "out" | "system";
  kind: "text" | "unsupported" | "event";
  body: string | null;
  status: string;
  error: string | null;
  sender_id: string | null;
  ai: boolean;
  /** Saiu por uma automação. */
  auto: boolean;
  created_at: string;
};
export type ScheduledRow = { id: string; body: string; send_at: string; status: "agendada" | "falhou" };
export type SuggestionRow = { id: string; body: string; reason: string | null };
export type AssistantRow = { state: "ativa" | "parada"; reason: string | null; summary: string | null; replies: number };

export async function getConversation(orgId: string, id: string) {
  const supabase = await createClient();
  const [{ data: conv }, { data: msgs }, { data: scheduled }, { data: assistant }, { data: suggestion }] = await Promise.all([
    supabase.from("conversations").select(COLS).eq("organization_id", orgId).eq("id", id).maybeSingle(),
    supabase
      .from("messages")
      .select("id,direction,kind,body,status,error,sender_id,ai,auto,created_at")
      .eq("conversation_id", id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(150),
    supabase
      .from("scheduled_messages")
      .select("id,body,send_at,status")
      .eq("conversation_id", id)
      .in("status", ["agendada", "falhou"])
      .order("send_at")
      .limit(20),
    supabase.from("ai_conversations").select("state,reason,summary,replies").eq("conversation_id", id).maybeSingle(),
    supabase.from("ai_suggestions").select("id,body,reason").eq("conversation_id", id).eq("status", "pendente").maybeSingle(),
  ]);
  if (!conv) return null;
  return {
    conversation: conv as unknown as ConversationRow,
    messages: ((msgs ?? []) as MessageRow[]).reverse(),
    scheduled: (scheduled ?? []) as ScheduledRow[],
    assistant: assistant as AssistantRow | null,
    suggestion: suggestion as SuggestionRow | null,
  };
}

/** O que a assistente fez nas conversas da lista: sugestão esperando, atendendo ou passou para a equipe. */
export async function assistantMarks(ids: string[]) {
  const marks = new Map<string, "sugestao" | "atendendo" | "equipe">();
  if (!ids.length) return marks;
  const supabase = await createClient();
  // Em blocos: a lista vai na URL do pedido.
  for (let i = 0; i < ids.length; i += 100) {
    const some = ids.slice(i, i + 100);
    const [{ data: states }, { data: waiting }] = await Promise.all([
      supabase.from("ai_conversations").select("conversation_id,state,reason").gt("replies", 0).in("conversation_id", some),
      supabase.from("ai_suggestions").select("conversation_id").eq("status", "pendente").in("conversation_id", some),
    ]);
    for (const a of states ?? [])
      if (a.state === "ativa") marks.set(a.conversation_id, "atendendo");
      else if (a.reason !== "equipe") marks.set(a.conversation_id, "equipe");
    for (const w of waiting ?? []) marks.set(w.conversation_id, "sugestao");
  }
  return marks;
}

export async function teamMembers(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("memberships")
    .select("user_id, profiles(full_name)")
    .eq("organization_id", orgId)
    .order("created_at");
  return ((data ?? []) as unknown as { user_id: string; profiles: { full_name: string | null } | null }[]).map((m) => ({
    id: m.user_id,
    name: m.profiles?.full_name ?? "Sem nome",
  }));
}

export async function openConversationFor(orgId: string, contactId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("conversations")
    .select("id")
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .eq("status", "open")
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

/** A clínica tem WhatsApp conectado? (sem ler o token) */
export async function whatsappAccount(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("whatsapp_accounts")
    .select("id,phone_number_id,waba_id,display_phone,status,updated_at")
    .eq("organization_id", orgId)
    .maybeSingle();
  return data as {
    id: string;
    phone_number_id: string;
    waba_id: string | null;
    display_phone: string;
    status: string;
    updated_at: string;
  } | null;
}
