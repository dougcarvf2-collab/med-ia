import "server-only";
import { createClient } from "@/infrastructure/supabase/server";
import { dayRange, type ApptKind, type ApptStatus, type Hours } from "./schema";

export type Appointment = {
  id: string;
  starts_at: string;
  duration_min: number;
  kind: ApptKind;
  status: ApptStatus;
  notes: string | null;
  contact: { id: string; name: string; phone: string };
  professional: string | null;
  /** Lembrete automático desta data já enviado. */
  reminded: boolean;
  /** Respondeu ao lembrete que quer outro horário. */
  wantsChange: boolean;
};

/** Horários de um intervalo de dias. O RLS já limita à clínica; o filtro usa o índice (clínica, início). */
export async function listAppointments(orgId: string, from: string, days: number, professionalId?: string): Promise<Appointment[]> {
  const supabase = await createClient();
  const { start, end } = dayRange(from, days);
  let query = supabase
    .from("appointments")
    .select("id,starts_at,duration_min,kind,status,notes,professional_id,contacts(id,name,phone),appointment_reminders(starts_at,answer)")
    .eq("organization_id", orgId)
    .gte("starts_at", start)
    .lt("starts_at", end)
    .order("starts_at")
    .limit(500);
  if (professionalId) query = query.eq("professional_id", professionalId);
  const { data, error } = await query;
  if (error) throw new Error("appointments_list_failed");

  const ids = [...new Set((data ?? []).map((a) => a.professional_id).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: people } = await supabase.from("profiles").select("id,full_name").in("id", ids);
    (people ?? []).forEach((p) => names.set(p.id, p.full_name ?? ""));
  }
  return (data ?? []).map((a) => {
    // Só o lembrete da data atual: remarcou, o antigo não conta.
    const reminder = a.appointment_reminders.find((r) => Date.parse(r.starts_at) === Date.parse(a.starts_at));
    return {
      id: a.id,
      starts_at: a.starts_at,
      duration_min: a.duration_min,
      kind: a.kind as ApptKind,
      status: a.status as ApptStatus,
      notes: a.notes,
      contact: a.contacts as unknown as Appointment["contact"],
      professional: a.professional_id ? (names.get(a.professional_id) ?? null) : null,
      reminded: Boolean(reminder),
      wantsChange: a.status === "agendado" && reminder?.answer === "remarcar",
    };
  });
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

/** Um horário, para editar. */
export async function getAppointment(orgId: string, id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("appointments")
    .select("id,starts_at,duration_min,kind,status,notes,professional_id,fit_in,contacts(id,name,phone)")
    .eq("organization_id", orgId)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return {
    ...data,
    kind: data.kind as ApptKind,
    status: data.status as ApptStatus,
    contact: data.contacts as unknown as Appointment["contact"],
  };
}

export async function professionalHours(orgId: string, userId: string): Promise<Hours[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("professional_hours")
    .select("weekday,start_min,end_min")
    .eq("organization_id", orgId)
    .eq("user_id", userId)
    .order("weekday")
    .order("start_min");
  if (error) throw new Error("professional_hours_failed");
  return data.map((h) => ({ weekday: h.weekday, start: h.start_min, end: h.end_min }));
}
