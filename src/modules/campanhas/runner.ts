import "server-only";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { whatsappChannel } from "@/modules/whatsapp/channel";
import { sendTemplate } from "@/modules/whatsapp/client";
import { peopleInLabels } from "@/modules/whatsapp/labels";
import { CAMPAIGN_DAILY_LIMIT, CAMPAIGN_INTERVAL_MS, CAMPAIGN_JITTER_MS, daytime } from "@/modules/whatsapp/web";
import { BATCH_SIZE, audienceOf, firstName, renderBody, type Audience } from "./schema";

type Admin = ReturnType<typeof createAdminClient>;

/** Sem ninguém para receber agora (noite ou teto diário): olha de novo depois deste tempo. */
const CAMPAIGN_PAUSE_MS = 120_000;

/** Público por etiqueta do WhatsApp: contatos que recebem e quem ainda falta cadastrar. */
async function labelAudience(db: Admin, orgId: string, a: Audience) {
  const { contacts, missing } = await peopleInLabels(db, orgId, a.labelIds ?? []);
  const any = !a.statuses?.length;
  return {
    ids: contacts
      .filter((c) => !c.opt_out && (any || (a.statuses as string[]).includes(c.status)))
      .map((c) => c.id),
    missing: any || a.statuses!.includes("novo") ? missing : [],
  };
}

/** Quantos receberiam agora. Quem está etiquetado e ainda não é contato já conta. */
export async function audienceSize(db: Admin, orgId: string, audience: Audience): Promise<number> {
  const a = audienceOf(audience);
  if (!a.labelIds) return (await audienceIds(db, orgId, a)).length;
  const { ids, missing } = await labelAudience(db, orgId, a);
  return ids.length + missing.length;
}

/** Cadastra quem está nas etiquetas escolhidas e ainda não é contato. */
async function registerLabelPeople(db: Admin, orgId: string, a: Audience) {
  const { missing } = await labelAudience(db, orgId, a);
  for (let i = 0; i < missing.length; i += 500) {
    const rows = missing.slice(i, i + 500).map(({ phone, name }) => ({
      organization_id: orgId,
      name: name && name.trim().length >= 2 ? name.trim() : `WhatsApp ${phone.slice(-4)}`,
      phone,
      source: "whatsapp",
      created_by: null,
    }));
    const { error } = await db
      .from("contacts")
      .upsert(rows, { onConflict: "organization_id,phone", ignoreDuplicates: true });
    if (error) throw new Error("label_contacts_failed");
  }
}

/** IDs dos contatos do público (sem quem pediu para não receber). */
export async function audienceIds(db: Admin, orgId: string, audience: Audience): Promise<string[]> {
  const a = audienceOf(audience);
  if (a.labelIds) return (await labelAudience(db, orgId, a)).ids;
  const ids: string[] = [];
  for (let page = 0; page < 50; page++) {
    let q = db
      .from("contacts")
      .select(a.tagIds?.length ? "id,contact_tags!inner(tag_id)" : "id")
      .eq("organization_id", orgId)
      .eq("opt_out", false)
      .order("id")
      .range(page * 1000, page * 1000 + 999);
    if (a.statuses?.length) q = q.in("status", a.statuses);
    if (a.tagIds?.length) q = q.in("contact_tags.tag_id", a.tagIds);
    // Agenda do celular tem família e fornecedor: sem etiqueta escolhida, só recebe quem já conversou com a clínica.
    else q = q.neq("source", "agenda");
    const { data, error } = await q;
    if (error) throw new Error("audience_failed");
    (data as unknown as { id: string }[]).forEach((r) => ids.push(r.id));
    if (!data || data.length < 1000) break;
  }
  return [...new Set(ids)];
}

/** Monta a lista de destinatários uma única vez (foto do público no início do envio). */
async function snapshot(db: Admin, c: { id: string; organization_id: string; audience: unknown }) {
  const audience = audienceOf(c.audience);
  if (audience.labelIds) await registerLabelPeople(db, c.organization_id, audience);
  const ids = await audienceIds(db, c.organization_id, audience);
  for (let i = 0; i < ids.length; i += 500) {
    const rows = ids.slice(i, i + 500).map((contact_id) => ({
      organization_id: c.organization_id,
      campaign_id: c.id,
      contact_id,
    }));
    const { error } = await db
      .from("campaign_recipients")
      .upsert(rows, { onConflict: "campaign_id,contact_id", ignoreDuplicates: true });
    if (error) throw new Error("snapshot_failed");
  }
  return ids.length;
}

async function account(db: Admin, orgId: string) {
  const { data } = await db
    .from("whatsapp_accounts")
    .select("phone_number_id,access_token,status")
    .eq("organization_id", orgId)
    .maybeSingle();
  return data && data.status === "active" ? data : null;
}

/** A clínica consegue disparar esta campanha agora? Cada campanha sai só pelo canal em que foi criada. */
export async function channelReady(db: Admin, orgId: string, channel: "cloud" | "web") {
  if (channel === "cloud") return (await account(db, orgId)) !== null;
  return (await whatsappChannel(db, orgId)).channel === "web";
}

/**
 * Registra a mensagem no histórico do contato (conversa aberta ou uma nova, já concluída).
 * Pela API oficial ela já saiu (waId); pelo WhatsApp Web ela entra na fila da extensão.
 */
async function logMessage(db: Admin, orgId: string, contactId: string, body: string, waId: string | null) {
  let { data: conv } = await db
    .from("conversations")
    .select("id")
    .eq("contact_id", contactId)
    .eq("status", "open")
    .maybeSingle();
  if (!conv) {
    const created = await db
      .from("conversations")
      .insert({ organization_id: orgId, contact_id: contactId, status: "closed", last_preview: body.slice(0, 140) })
      .select("id")
      .single();
    conv = created.data;
  } else {
    await db
      .from("conversations")
      .update({ last_message_at: new Date().toISOString(), last_preview: body.slice(0, 140) })
      .eq("id", conv.id);
  }
  if (!conv) return null;
  const { data } = await db
    .from("messages")
    .insert({
      organization_id: orgId,
      conversation_id: conv.id,
      direction: "out",
      body,
      ...(waId ? { wa_message_id: waId, status: "sent" } : { status: "queued", channel: "web" }),
    })
    .select("id")
    .single();
  return data?.id ?? null;
}

/** Agendada → enviando, com a foto do público. Trava simples: só quem muda o status segue. */
async function begin(db: Admin, c: { id: string; organization_id: string; audience: unknown }) {
  const { data: got } = await db
    .from("campaigns")
    .update({ status: "enviando", started_at: new Date().toISOString() })
    .eq("id", c.id)
    .eq("status", "agendada")
    .select("id");
  if (!got?.length) return false;
  const total = await snapshot(db, c);
  await db.from("campaigns").update({ total }).eq("id", c.id);
  return true;
}

/** Contadores a partir dos destinatários (fonte única da verdade). Conclui quando ninguém falta. */
async function refreshCounters(db: Admin, campaignId: string) {
  const count = async (status: string) =>
    (
      await db
        .from("campaign_recipients")
        .select("id", { count: "exact", head: true })
        .eq("campaign_id", campaignId)
        .eq("status", status)
    ).count ?? 0;
  const [sent, failed, skipped, remaining] = await Promise.all([
    count("enviada"),
    count("falhou"),
    count("ignorada"),
    count("pendente"),
  ]);
  await db
    .from("campaigns")
    .update({
      sent,
      failed,
      skipped,
      ...(remaining === 0 ? { status: "concluida", finished_at: new Date().toISOString() } : {}),
    })
    .eq("id", campaignId)
    .eq("status", "enviando");
  return remaining;
}

/** Depois de resultados de envio da extensão: atualiza os números das campanhas em andamento. */
export async function refreshWebCampaigns(db: Admin, orgId: string) {
  const { data } = await db
    .from("campaigns")
    .select("id")
    .eq("organization_id", orgId)
    .eq("channel", "web")
    .eq("status", "enviando");
  for (const c of data ?? []) await refreshCounters(db, c.id);
}

/**
 * WhatsApp Web: coloca na fila a próxima mensagem de campanha da clínica, uma por vez, respeitando
 * o intervalo e o teto diário. Chamada a cada troca com a extensão; não depende de cron.
 */
export async function queueNextCampaignMessage(db: Admin, orgId: string) {
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const { data: list, error: listError } = await db
    .from("campaigns")
    .select("id,organization_id,status,body_preview,uses_name,audience,scheduled_at,day_only")
    .eq("organization_id", orgId)
    .eq("channel", "web")
    .or(`status.eq.enviando,and(status.eq.agendada,scheduled_at.lte.${iso})`)
    .order("scheduled_at")
    .limit(20);
  if (listError) throw new Error("campaign_list_failed");
  if (!list?.length) return;
  const pause = () =>
    db
      .from("whatsapp_web_connections")
      .update({ last_campaign_at: new Date(now + CAMPAIGN_PAUSE_MS - CAMPAIGN_INTERVAL_MS).toISOString() })
      .eq("organization_id", orgId)
      .lte("last_campaign_at", iso);
  // De noite, uma campanha "só de dia" não segura a que pode sair.
  const c = list.find((x) => !x.day_only || daytime(new Date(now)));
  if (!c) return void (await pause());

  // Reserva a vez: duas trocas ao mesmo tempo não disparam duas mensagens.
  const { data: turn, error: turnError } = await db
    .from("whatsapp_web_connections")
    .update({ last_campaign_at: new Date(now + Math.random() * CAMPAIGN_JITTER_MS).toISOString() })
    .eq("organization_id", orgId)
    .lte("last_campaign_at", new Date(now - CAMPAIGN_INTERVAL_MS).toISOString())
    .select("organization_id");
  if (turnError) throw new Error("campaign_turn_failed");
  if (!turn?.length) return;

  if (c.status === "agendada" && !(await begin(db, c))) return;
  if ((await refreshCounters(db, c.id)) === 0) return;

  const { count: today } = await db
    .from("campaign_recipients")
    .select("id,messages!inner(channel)", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("messages.channel", "web")
    .gte("processed_at", new Date(now - 86_400_000).toISOString());
  if ((today ?? 0) >= CAMPAIGN_DAILY_LIMIT) return void (await pause());

  const { data: next } = await db
    .from("campaign_recipients")
    .select("id,contact_id,contacts(name,opt_out)")
    .eq("campaign_id", c.id)
    .eq("status", "pendente")
    .is("message_id", null)
    .order("id")
    .limit(20);
  for (const r of next ?? []) {
    const ct = r.contacts as unknown as { name: string; opt_out: boolean } | null;
    if (!ct || ct.opt_out) {
      await db
        .from("campaign_recipients")
        .update({ status: "ignorada", error: "Pediu para não receber", processed_at: iso })
        .eq("id", r.id);
      continue;
    }
    const messageId = await logMessage(db, orgId, r.contact_id, renderBody(c.body_preview, ct.name, c.uses_name), null);
    // Sem vínculo a mensagem não pode sair: a próxima vez mandaria outra para a mesma pessoa.
    const { error } = await db.from("campaign_recipients").update({ message_id: messageId }).eq("id", r.id);
    if (error && messageId) await db.from("messages").delete().eq("id", messageId);
    return;
  }
}

/**
 * Envia o próximo lote de uma campanha. Começa (foto do público) se ainda não começou.
 * Devolve quantos ainda faltam. Seguro para chamar de novo: cada destinatário sai uma vez só.
 */
export async function processCampaign(
  db: Admin,
  campaignId: string,
  max = BATCH_SIZE,
): Promise<{ remaining: number; error?: string }> {
  const { data: c } = await db
    .from("campaigns")
    .select("id,organization_id,status,channel,template_name,template_lang,body_preview,uses_name,audience")
    .eq("id", campaignId)
    .maybeSingle();
  if (!c || c.status === "cancelada" || c.status === "concluida" || c.status === "rascunho") return { remaining: 0 };

  if (c.channel === "web") {
    // Quem envia é a extensão, uma por vez; aqui a campanha só começa.
    if (!(await channelReady(db, c.organization_id, "web"))) {
      return { remaining: -1, error: "WhatsApp Web não conectado. Conecte em Configurações." };
    }
    if (c.status === "agendada") await begin(db, c);
    return { remaining: await refreshCounters(db, c.id) };
  }

  const acc = await account(db, c.organization_id);
  if (!acc) return { remaining: -1, error: "WhatsApp não conectado. Conecte em Configurações." };

  if (c.status === "agendada" && !(await begin(db, c))) return { remaining: -1 };

  const { data: batch } = await db
    .from("campaign_recipients")
    .select("id,contact_id,contacts(name,phone,opt_out)")
    .eq("campaign_id", c.id)
    .eq("status", "pendente")
    .order("id")
    .limit(max);

  for (const r of batch ?? []) {
    const ct = r.contacts as unknown as { name: string; phone: string; opt_out: boolean } | null;
    const now = new Date().toISOString();
    if (!ct || ct.opt_out) {
      await db
        .from("campaign_recipients")
        .update({ status: "ignorada", error: "Pediu para não receber", processed_at: now })
        .eq("id", r.id);
      continue;
    }
    const res = await sendTemplate({
      phoneNumberId: acc.phone_number_id,
      token: acc.access_token,
      to: ct.phone,
      name: c.template_name,
      lang: c.template_lang,
      params: c.uses_name ? [firstName(ct.name) || "tudo bem"] : [],
    });
    if (res.ok) {
      const messageId = await logMessage(
        db,
        c.organization_id,
        r.contact_id,
        renderBody(c.body_preview, ct.name, c.uses_name),
        res.waMessageId,
      );
      await db
        .from("campaign_recipients")
        .update({ status: "enviada", message_id: messageId, processed_at: now })
        .eq("id", r.id);
    } else {
      await db
        .from("campaign_recipients")
        .update({ status: "falhou", error: res.error.slice(0, 300), processed_at: now })
        .eq("id", r.id);
    }
  }

  return { remaining: await refreshCounters(db, c.id) };
}

/** Para o agendador: começa as campanhas vencidas e continua as que estão enviando. */
export async function runDue(db: Admin, budget = 200) {
  const { data } = await db
    .from("campaigns")
    .select("id,status,scheduled_at")
    .eq("channel", "cloud") // as do WhatsApp Web andam pela extensão
    .in("status", ["agendada", "enviando"])
    .order("scheduled_at", { ascending: true, nullsFirst: true })
    .limit(20);
  const due = (data ?? []).filter(
    (c) => c.status === "enviando" || (c.scheduled_at && Date.parse(c.scheduled_at) <= Date.now()),
  );
  let left = budget;
  const done: string[] = [];
  for (const c of due) {
    if (left <= 0) break;
    const n = Math.min(BATCH_SIZE, left);
    await processCampaign(db, c.id, n);
    left -= n;
    done.push(c.id);
  }
  return { processed: done.length };
}
