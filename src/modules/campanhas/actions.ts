"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/infrastructure/supabase/server";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { requireOrgSession } from "@/core/auth/session";
import { audit } from "@/core/audit";
import type { FormState } from "@/core/auth/actions";
import { audienceOf, readCampaignForm } from "./schema";
import { audienceSize, channelReady, processCampaign } from "./runner";
import { listLabels } from "@/modules/whatsapp/labels";
import { whatsappChannel } from "@/modules/whatsapp/channel";
import { daytime } from "@/modules/whatsapp/web";

const uuid = z.string().uuid();

export async function createCampaign(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("campaigns:manage");
  const channel = (await whatsappChannel(createAdminClient(), s.org.id)).channel === "web" ? "web" : "cloud";
  const parsed = readCampaignForm(form, channel);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const labelIds = v.audience.labelIds;
  if (labelIds) {
    const known = new Set((await listLabels(createAdminClient(), s.org.id)).map((l) => l.id));
    if (!labelIds.every((id) => known.has(id)))
      return { error: "As etiquetas do WhatsApp mudaram. Atualize a página e escolha de novo." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("campaigns")
    .insert({
      organization_id: s.org.id,
      name: v.name,
      channel,
      template_name: v.templateName,
      template_lang: v.templateLang,
      body_preview: v.bodyPreview,
      uses_name: v.usesName,
      audience: v.audience,
      day_only: v.dayOnly,
      status: v.scheduledAt ? "agendada" : "rascunho",
      scheduled_at: v.scheduledAt,
      created_by: s.userId,
    })
    .select("id")
    .single();
  if (error || !data) return { error: "Não foi possível salvar a campanha." };

  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "campaign.created",
    entity: "campaign",
    entityId: data.id,
    meta: { scheduled: Boolean(v.scheduledAt) },
  });
  revalidatePath("/campanhas");
  redirect(`/campanhas/${data.id}`);
}

/** Dispara agora: começa e envia o primeiro lote. O resto segue em "Enviar próximo lote" ou pelo agendador. */
export async function startCampaign(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("campaigns:manage");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return { error: "Campanha inválida." };

  const admin = createAdminClient();
  const supabase = await createClient();
  const { data: own } = await supabase
    .from("campaigns")
    .select("channel,audience,day_only")
    .eq("organization_id", s.org.id)
    .eq("id", id.data)
    .maybeSingle();
  if (!own) return { error: "Campanha não encontrada." };
  if (!(await channelReady(admin, s.org.id, own.channel))) {
    return {
      error:
        own.channel === "web"
          ? "Conecte o WhatsApp Web em Configurações antes de disparar."
          : "Esta campanha usa um modelo da Meta e precisa da API oficial conectada. Para enviar pelo WhatsApp Web, crie uma nova campanha.",
    };
  }
  if (audienceOf(own.audience).labelIds && !(await audienceSize(admin, s.org.id, audienceOf(own.audience)))) {
    return { error: "Ninguém nessas etiquetas pode receber agora. Confira no celular ou crie outra campanha." };
  }
  const { data } = await supabase
    .from("campaigns")
    .update({ status: "agendada", scheduled_at: new Date().toISOString() })
    .eq("organization_id", s.org.id)
    .eq("id", id.data)
    .in("status", ["rascunho", "agendada"])
    .select("id");
  if (!data?.length) return { error: "Essa campanha não pode ser disparada." };

  const r = await processCampaign(admin, id.data);
  await audit({
    organizationId: s.org.id,
    actorId: s.userId,
    action: "campaign.started",
    entity: "campaign",
    entityId: id.data,
  });
  revalidatePath(`/campanhas/${id.data}`);
  revalidatePath("/campanhas");
  if (r.error) return { error: r.error };
  if (own.channel === "web" && r.remaining > 0) {
    const waits = own.day_only && !daytime(new Date());
    return {
      ok: waits
        ? `Tudo pronto para ${r.remaining}. O envio começa às 8h.`
        : `Envio iniciado para ${r.remaining}. Sai uma mensagem a cada 30 a 60 segundos.`,
    };
  }
  return { ok: r.remaining > 0 ? `Primeiro lote enviado. Faltam ${r.remaining}.` : "Campanha enviada." };
}

export async function sendNextBatch(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireOrgSession("campaigns:manage");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return { error: "Campanha inválida." };
  // Confere que a campanha é desta clínica (o cliente admin ignora o RLS).
  const supabase = await createClient();
  const { data: own } = await supabase
    .from("campaigns")
    .select("id")
    .eq("organization_id", s.org.id)
    .eq("id", id.data)
    .maybeSingle();
  if (!own) return { error: "Campanha não encontrada." };
  const r = await processCampaign(createAdminClient(), id.data);
  revalidatePath(`/campanhas/${id.data}`);
  if (r.error) return { error: r.error };
  return { ok: r.remaining > 0 ? `Lote enviado. Faltam ${r.remaining}.` : "Campanha concluída." };
}

export async function cancelCampaign(form: FormData) {
  const s = await requireOrgSession("campaigns:manage");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  // "enviando" só muda pelo servidor: o cancelamento usa o admin, restrito à clínica.
  const { data } = await createAdminClient()
    .from("campaigns")
    .update({ status: "cancelada", finished_at: new Date().toISOString() })
    .eq("organization_id", s.org.id)
    .eq("id", id.data)
    .in("status", ["rascunho", "agendada", "enviando"])
    .select("id");
  if (data?.length) {
    await audit({
      organizationId: s.org.id,
      actorId: s.userId,
      action: "campaign.cancelled",
      entity: "campaign",
      entityId: id.data,
    });
  }
  revalidatePath(`/campanhas/${id.data}`);
  revalidatePath("/campanhas");
}

export async function deleteCampaign(form: FormData) {
  const s = await requireOrgSession("campaigns:manage");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.from("campaigns").delete().eq("organization_id", s.org.id).eq("id", id.data);
  revalidatePath("/campanhas");
  redirect("/campanhas");
}

/** Marca ou desmarca "não quer receber campanhas" na ficha do contato. */
export async function setOptOut(form: FormData) {
  const s = await requireOrgSession("crm:edit");
  const parsed = z
    .object({ id: uuid, optOut: z.enum(["true", "false"]) })
    .safeParse({ id: form.get("id"), optOut: form.get("optOut") });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase
    .from("contacts")
    .update({ opt_out: parsed.data.optOut === "true" })
    .eq("organization_id", s.org.id)
    .eq("id", parsed.data.id);
  revalidatePath(`/contatos/${parsed.data.id}`);
}
