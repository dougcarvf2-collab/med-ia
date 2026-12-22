"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/infrastructure/supabase/server";
import { requireOrgSession } from "@/core/auth/session";
import type { FormState } from "@/core/auth/actions";
import { APPT_STATUS, readAppointmentForm } from "./schema";

/* Escritas com a sessão do usuário: o RLS e o gatilho do banco barram outra clínica. */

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
    created_by: s.userId,
  });
  if (error) {
    return {
      error: error.message.includes("professional_not_member")
        ? "Esse profissional não faz parte da equipe."
        : error.message.includes("cross_org_reference")
          ? "Contato não encontrado."
          : "Não foi possível salvar o horário.",
    };
  }
  // Contato que estava novo ou em atendimento passa a "agendado".
  await supabase
    .from("contacts")
    .update({ status: "agendado" })
    .eq("organization_id", s.org.id)
    .eq("id", v.contactId)
    .in("status", ["novo", "em_atendimento"]);

  revalidatePath("/agenda");
  redirect(`/agenda?dia=${v.day}`);
}

export async function setAppointmentStatus(form: FormData) {
  const s = await requireOrgSession("agenda:edit");
  const parsed = z
    .object({ id: z.string().uuid(), status: z.enum(APPT_STATUS) })
    .safeParse({ id: form.get("id"), status: form.get("status") });
  if (!parsed.success) return;
  const supabase = await createClient();
  const { data } = await supabase
    .from("appointments")
    .update({ status: parsed.data.status })
    .eq("organization_id", s.org.id)
    .eq("id", parsed.data.id)
    .select("contact_id,starts_at")
    .maybeSingle();
  // Compareceu: o contato vira paciente da clínica (relacionamento, não dado clínico).
  if (data && parsed.data.status === "concluido") {
    await supabase
      .from("contacts")
      .update({ status: "paciente" })
      .eq("organization_id", s.org.id)
      .eq("id", data.contact_id)
      .neq("status", "paciente");
  }
  revalidatePath("/agenda");
  if (data) revalidatePath(`/contatos/${data.contact_id}`);
}
