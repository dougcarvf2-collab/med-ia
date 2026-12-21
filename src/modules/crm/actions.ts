"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/infrastructure/supabase/server";
import { requireOrgSession } from "@/core/auth/session";
import { audit } from "@/core/audit";
import type { FormState } from "@/core/auth/actions";
import { CONTACT_STATUS, TAG_COLORS, readContactForm } from "./schema";

const uuid = z.string().uuid();

function friendly(code: string | undefined): string {
  if (code === "23505") return "Já existe um contato com esse telefone.";
  if (code === "42501") return "Você não tem permissão para isso.";
  return "Não foi possível salvar. Tente de novo.";
}

/* Todas as escritas usam a sessão do usuário: o RLS do banco é a barreira final entre clínicas. */

export async function createContact(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("crm:edit");
  const parsed = readContactForm(form);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contacts")
    .insert({ ...parsed.data, organization_id: s.org.id, created_by: s.userId })
    .select("id")
    .single();
  if (error || !data) return { error: friendly(error?.code) };

  revalidatePath("/contatos");
  redirect(`/contatos/${data.id}?criado=1`);
}

export async function updateContact(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("crm:edit");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return { error: "Contato inválido." };
  const parsed = readContactForm(form);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contacts")
    .update(parsed.data)
    .eq("organization_id", s.org.id)
    .eq("id", id.data)
    .select("id");
  if (error) return { error: friendly(error.code) };
  if (!data?.length) return { error: "Contato não encontrado." };

  revalidatePath(`/contatos/${id.data}`);
  revalidatePath("/contatos");
  return { ok: "Contato salvo." };
}

export async function setContactStatus(form: FormData) {
  const s = await requireOrgSession("crm:edit");
  const parsed = z
    .object({ id: uuid, status: z.enum(CONTACT_STATUS) })
    .safeParse({ id: form.get("id"), status: form.get("status") });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.from("contacts").update({ status: parsed.data.status }).eq("organization_id", s.org.id).eq("id", parsed.data.id);
  revalidatePath(`/contatos/${parsed.data.id}`);
  revalidatePath("/contatos");
}

/** Liga uma etiqueta ao contato. Se o nome ainda não existe na clínica, cria a etiqueta. */
export async function addTag(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("crm:edit");
  const parsed = z
    .object({
      contactId: uuid,
      name: z.string().trim().min(1, "Digite o nome da etiqueta.").max(40, "Use no máximo 40 caracteres."),
      color: z.enum(TAG_COLORS).catch("teal"),
    })
    .safeParse({ contactId: form.get("contactId"), name: form.get("name"), color: form.get("color") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { contactId, name, color } = parsed.data;

  const supabase = await createClient();
  let { data: tag } = await supabase
    .from("tags")
    .select("id")
    .eq("organization_id", s.org.id)
    .ilike("name", name.replace(/[%_\\]/g, "\\$&"))
    .maybeSingle();
  if (!tag) {
    const created = await supabase.from("tags").insert({ organization_id: s.org.id, name, color }).select("id").single();
    if (created.error) return { error: friendly(created.error.code) };
    tag = created.data;
  }
  const { error } = await supabase
    .from("contact_tags")
    .insert({ contact_id: contactId, tag_id: tag.id, organization_id: s.org.id });
  if (error && error.code !== "23505") return { error: friendly(error.code) };

  revalidatePath(`/contatos/${contactId}`);
  return { ok: error ? "O contato já tem essa etiqueta." : undefined };
}

export async function removeTag(form: FormData) {
  const s = await requireOrgSession("crm:edit");
  const parsed = z
    .object({ contactId: uuid, tagId: uuid })
    .safeParse({ contactId: form.get("contactId"), tagId: form.get("tagId") });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase
    .from("contact_tags")
    .delete()
    .eq("organization_id", s.org.id)
    .eq("contact_id", parsed.data.contactId)
    .eq("tag_id", parsed.data.tagId);
  revalidatePath(`/contatos/${parsed.data.contactId}`);
}

export async function addNote(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("crm:edit");
  const parsed = z
    .object({
      contactId: uuid,
      body: z.string().trim().min(1, "Escreva a anotação.").max(1000, "Use no máximo 1.000 caracteres."),
    })
    .safeParse({ contactId: form.get("contactId"), body: form.get("body") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase
    .from("contact_events")
    .insert({ organization_id: s.org.id, contact_id: parsed.data.contactId, kind: "note", body: parsed.data.body });
  if (error) return { error: friendly(error.code) };
  revalidatePath(`/contatos/${parsed.data.contactId}`);
  return { ok: "Anotação registrada." };
}

export async function deleteContact(form: FormData) {
  const s = await requireOrgSession("crm:delete");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  const { data } = await supabase.from("contacts").delete().eq("organization_id", s.org.id).eq("id", id.data).select("id");
  if (data?.length) {
    // Sem nome ou telefone no registro: só o identificador.
    await audit({ organizationId: s.org.id, actorId: s.userId, action: "contact.deleted", entity: "contact", entityId: id.data });
  }
  revalidatePath("/contatos");
  redirect("/contatos");
}
