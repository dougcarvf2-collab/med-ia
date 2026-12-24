"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { createClient } from "@/infrastructure/supabase/server";
import { audit } from "@/core/audit";
import { requireOrgSession } from "@/core/auth/session";
import type { FormState } from "@/core/auth/actions";
import { listAppointments, professionalHours } from "./queries";
import {
  APPT_STATUS,
  freeSlots,
  readAppointmentForm,
  readHoursForm,
  timeOf,
  toMin,
  today,
  weekdayOf,
} from "./schema";

/* Escritas com a sessão do usuário: o RLS e o gatilho do banco barram outra clínica. */

type Input = Extract<ReturnType<typeof readAppointmentForm>, { success: true }>["data"];

/** Recusas do banco (migrações 0005 e 0015) em português, com os horários livres do dia. */
async function refusal(message: string, orgId: string, v: Input, ignoreId?: string): Promise<string> {
  if (message.includes("professional_not_member")) return "Esse profissional não faz parte da equipe.";
  if (message.includes("cross_org_reference")) return "Contato não encontrado.";
  if (message.includes("contact_busy"))
    return "Esse contato já tem um horário nesse período. Se for isso mesmo, marque Encaixe.";
  const taken = message.includes("slot_taken");
  if (!v.professionalId || (!taken && !message.includes("out_of_hours"))) return "Não foi possível salvar o horário.";

  const now = new Date();
  const [hours, booked] = await Promise.all([
    professionalHours(orgId, v.professionalId),
    listAppointments(orgId, v.day, 1, v.professionalId),
  ]);
  const open = hours.length ? hours.filter((h) => h.weekday === weekdayOf(v.day)) : [{ start: 480, end: 1080 }];
  if (!open.length) return "Esse profissional não atende nesse dia da semana. Escolha outro dia ou marque Encaixe.";
  const busy = booked
    .filter((a) => a.id !== ignoreId && a.status !== "cancelado" && a.status !== "faltou")
    .map((a) => ({ start: toMin(timeOf(a.starts_at)), end: toMin(timeOf(a.starts_at)) + a.duration_min }));
  const from = v.day === today(now) ? toMin(timeOf(now.toISOString())) : 0;
  const free = v.day < today(now) ? [] : freeSlots(open, busy, v.duration, toMin(v.time), from);
  return [
    taken ? "Esse profissional já tem um horário nesse período." : "Esse horário fica fora do atendimento do profissional.",
    free.length ? `Livres nesse dia: ${free.join(", ")}.` : "Não achei horário livre nesse dia.",
    "Para marcar assim mesmo, use Encaixe.",
  ].join(" ");
}

type Db = Awaited<ReturnType<typeof createClient>>;

/** Contato que estava novo ou em atendimento passa a "agendado". */
const markScheduled = (supabase: Db, orgId: string, contactId: string) =>
  supabase
    .from("contacts")
    .update({ status: "agendado" })
    .eq("organization_id", orgId)
    .eq("id", contactId)
    .in("status", ["novo", "em_atendimento"]);

export async function createAppointment(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("agenda:edit");
  const parsed = readAppointmentForm(form);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.from("appointments").insert({
    organization_id: s.org.id,
    contact_id: v.contactId,
    professional_id: v.professionalId,
    starts_at: v.startsAt,
    duration_min: v.duration,
    kind: v.kind,
    notes: v.notes,
    fit_in: v.fitIn,
    created_by: s.userId,
  });
  if (error) return { error: await refusal(error.message, s.org.id, v) };
  await markScheduled(supabase, s.org.id, v.contactId);

  revalidatePath("/agenda");
  redirect(`/agenda?dia=${v.day}`);
}

/** Edita ou remarca. O contato não muda. Data nova volta para "Aguardando confirmação" e vale outro lembrete. */
export async function updateAppointment(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("agenda:edit");
  const id = z.string().uuid().safeParse(form.get("id"));
  const parsed = readAppointmentForm(form);
  if (!id.success) return { error: "Horário não encontrado." };
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  const supabase = await createClient();
  const { data: old } = await supabase
    .from("appointments")
    .select("starts_at,contact_id")
    .eq("organization_id", s.org.id)
    .eq("id", id.data)
    .maybeSingle();
  if (!old) return { error: "Horário não encontrado." };
  const again = Date.parse(old.starts_at) !== Date.parse(v.startsAt) && Date.parse(v.startsAt) > Date.now();
  const { data, error } = await supabase
    .from("appointments")
    .update({
      professional_id: v.professionalId,
      starts_at: v.startsAt,
      duration_min: v.duration,
      kind: v.kind,
      notes: v.notes,
      fit_in: v.fitIn,
      ...(again ? { status: "agendado" } : {}),
    })
    .eq("organization_id", s.org.id)
    .eq("id", id.data)
    .select("id");
  if (error) return { error: await refusal(error.message, s.org.id, v, id.data) };
  if (!data.length) return { error: "Horário não encontrado." };
  if (again) await markScheduled(supabase, s.org.id, old.contact_id);

  revalidatePath("/agenda");
  revalidatePath(`/contatos/${old.contact_id}`);
  redirect(`/agenda?dia=${v.day}`);
}

/** Troca os horários de atendimento de uma pessoa da equipe. O que já está marcado não muda. */
export async function saveProfessionalHours(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("team:manage");
  const user = z.string().uuid().safeParse(form.get("userId"));
  if (!user.success) return { error: "Escolha o profissional." };
  const read = readHoursForm(form);
  if ("error" in read) return { error: read.error };
  const { error } = await createAdminClient().rpc("save_professional_hours", {
    p_org: s.org.id, // a tabela só aceita quem é da equipe desta clínica
    p_user: user.data,
    p_hours: read.hours,
  });
  if (error) return { error: "Não foi possível salvar os horários. Tente de novo." };
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "agenda.hours_changed",
    entity: "membership",
    entityId: user.data,
  });
  revalidatePath("/agenda/horarios");
  return { ok: read.hours.length ? "Horários salvos." : "Horários salvos. Sem horário definido, a agenda aceita qualquer hora." };
}

/** Devolve o texto do erro quando não dá para mudar. */
export async function setAppointmentStatus(form: FormData): Promise<string | void> {
  const s = await requireOrgSession("agenda:edit");
  const parsed = z
    .object({ id: z.string().uuid(), status: z.enum(APPT_STATUS) })
    .safeParse({ id: form.get("id"), status: form.get("status") });
  if (!parsed.success) return "Situação inválida.";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("appointments")
    .update({ status: parsed.data.status })
    .eq("organization_id", s.org.id)
    .eq("id", parsed.data.id)
    .select("contact_id,starts_at")
    .maybeSingle();
  if (error) {
    return /slot_taken|contact_busy|out_of_hours/.test(error.message)
      ? "Esse período já foi ocupado ou está fora do atendimento. Use Editar para remarcar."
      : "Não foi possível mudar a situação. Tente de novo.";
  }
  if (!data) return "Horário não encontrado. Atualize a página.";
  // Compareceu: o contato vira paciente da clínica (relacionamento, não dado clínico).
  if (parsed.data.status === "concluido") {
    await supabase
      .from("contacts")
      .update({ status: "paciente" })
      .eq("organization_id", s.org.id)
      .eq("id", data.contact_id)
      .neq("status", "paciente");
  }
  revalidatePath("/agenda");
  revalidatePath(`/contatos/${data.contact_id}`);
}
