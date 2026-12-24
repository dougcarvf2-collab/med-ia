import "server-only";
import { createClient } from "@/infrastructure/supabase/server";
import { dayRange, type ApptKind, type ApptStatus } from "./schema";

export type Appointment = {
  id: string;
  starts_at: string;
  duration_min: number;
  kind: ApptKind;
  status: ApptStatus;
  notes: string | null;
  contact: { id: string; name: string; phone: string };
  professional: string | null;
  /** Respondeu ao lembrete que quer outro horário. */
  wantsChange: boolean;
};

/** Horários de um intervalo de dias. O RLS já limita à clínica; o filtro usa o índice (clínica, início). */
export async function listAppointments(orgId: string, from: string, days: number): Promise<Appointment[]> {
  const supabase = await createClient();
  const { start, end } = dayRange(from, days);
  const { data, error } = await supabase
    .from("appointments")
    .select("id,starts_at,duration_min,kind,status,notes,professional_id,contacts(id,name,phone),appointment_reminders(starts_at,answer)")
    .eq("organization_id", orgId)
    .gte("starts_at", start)
    .lt("starts_at", end)
    .order("starts_at")
    .limit(500);
  if (error) throw new Error("appointments_list_failed");

  const ids = [...new Set((data ?? []).map((a) => a.professional_id).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: people } = await supabase.from("profiles").select("id,full_name").in("id", ids);
    (people ?? []).forEach((p) => names.set(p.id, p.full_name ?? ""));
  }
  return (data ?? []).map((a) => ({
    id: a.id,
    starts_at: a.starts_at,
    duration_min: a.duration_min,
    kind: a.kind as ApptKind,
    status: a.status as ApptStatus,
    notes: a.notes,
    contact: a.contacts as unknown as Appointment["contact"],
    professional: a.professional_id ? (names.get(a.professional_id) ?? null) : null,
    wantsChange:
      a.status === "agendado" &&
      a.appointment_reminders.some((r) => r.answer === "remarcar" && Date.parse(r.starts_at) === Date.parse(a.starts_at)),
  }));
}

/** Contatos para escolher no novo horário (ordem alfabética, limite razoável). */
export async function contactOptions(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("contacts")
    .select("id,name,phone")
    .eq("organization_id", orgId)
    .neq("status", "inativo")
    .order("name")
    .limit(1000);
  return data ?? [];
}

/** Próximos horários de um contato, para a ficha. */
export async function contactAppointments(orgId: string, contactId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("appointments")
    .select("id,starts_at,kind,status")
    .eq("organization_id", orgId)
    .eq("contact_id", contactId)
    .gte("starts_at", new Date(Date.now() - 30 * 86_400_000).toISOString())
    .order("starts_at")
    .limit(10);
  return (data ?? []) as { id: string; starts_at: string; kind: ApptKind; status: ApptStatus }[];
}
