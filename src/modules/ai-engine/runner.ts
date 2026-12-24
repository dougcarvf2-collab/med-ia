import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import {
  AGENT,
  FAQ_MAX,
  MODEL,
  answerSchema,
  costUsd,
  emergency,
  finalReply,
  inOrder,
  openQuestion,
  systemPrompt,
  type Answer,
  type Faq,
  type Settings,
} from "./first-contact";

type Admin = ReturnType<typeof createAdminClient>;

/** A chave da Anthropic fica só na Vercel (ANTHROPIC_API_KEY). Sem ela, a assistente não liga. */
export const aiReady = () => Boolean(process.env.ANTHROPIC_API_KEY);

/** Contexto limitado: só o fim da conversa. */
const HISTORY = 20;
const HISTORY_MS = 3 * 86_400_000;
const MESSAGE_CHARS = 1000;

async function write(db: Admin, org: string, clinic: string, s: Settings, faq: Faq[], conv: string, known: boolean): Promise<Answer> {
  const { data, error } = await db
    .from("messages")
    .select("id,direction,body,ai,created_at")
    .eq("conversation_id", conv)
    .neq("direction", "system")
    .gte("created_at", new Date(Date.now() - HISTORY_MS).toISOString())
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(HISTORY);
  if (error) throw new Error("history_failed");
  const rows = inOrder(data as { id: number; direction: string; body: string | null; ai: boolean; created_at: string }[]);
  const news = rows.slice(rows.findLastIndex((m) => m.direction === "out") + 1);
  const urgent = emergency(news.map((m) => m.body ?? "").join("\n"));
  if (urgent) return urgent;

  const messages = rows.map((m) => ({
    role: m.direction === "in" ? ("user" as const) : ("assistant" as const),
    content: (m.body ?? "").slice(0, MESSAGE_CHARS) || "[mensagem sem texto]",
  }));
  while (messages[0]?.role === "assistant") messages.shift();
  const r = await new Anthropic({ maxRetries: 1, timeout: 20_000 }).messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: systemPrompt(s, clinic, new Date(), faq, known),
    messages,
    output_config: { effort: "low", format: zodOutputFormat(answerSchema) },
  });
  const input = r.usage.input_tokens + (r.usage.cache_creation_input_tokens ?? 0) + (r.usage.cache_read_input_tokens ?? 0);
  const { error: usageError } = await db.from("ai_usage").insert({
    organization_id: org,
    agent: AGENT,
    model: MODEL,
    input_tokens: input,
    output_tokens: r.usage.output_tokens,
    cost_usd: costUsd(input, r.usage.output_tokens),
  });
  if (usageError) console.error("ai_usage_failed", usageError.code);
  if (r.stop_reason !== "end_turn") throw new Error(`stopped_${r.stop_reason}`);
  const text = r.content.find((b) => b.type === "text")?.text ?? "";
  const answer = answerSchema.parse(JSON.parse(text));
  if (!answer.resposta.trim()) throw new Error("empty_answer");
  return answer;
}

/** Escreve para quem está esperando: envia ou deixa como sugestão, conforme a configuração. Chamada a cada troca com o WhatsApp; sem fila, não faz nada. */
export async function answerWaiting(db: Admin, org: string) {
  if (!aiReady()) return;
  const { data, error } = await db.rpc("claim_ai_conversations", { p_org: org, p_limit: 3 });
  if (error) return console.error("ai_claim_failed", error.code);
  const due = (data ?? []) as { conversation_id: string; message_id: number; replies: number; known: boolean }[];
  if (!due.length) return;
  const [{ data: s }, { data: faq, error: faqError }] = await Promise.all([
    db
      .from("ai_settings")
      .select("assistant_name,clinic_info,open_hour,close_hour,weekend,organizations!inner(name)")
      .eq("organization_id", org)
      .maybeSingle(),
    db.from("ai_faq").select("question,answer").eq("organization_id", org).eq("active", true).order("created_at").limit(FAQ_MAX),
  ]);
  if (!s || faqError) return console.error("ai_settings_failed", faqError?.code);
  const clinic = (s.organizations as unknown as { name: string }).name;
  await Promise.all(
    due.map(async (d) => {
      try {
        const answer = await write(db, org, clinic, s, faq, d.conversation_id, d.known);
        const { body, stop } = finalReply(answer, s, clinic, d.replies);
        const { error: saveError } = await db.rpc("finish_ai_reply", {
          p_conv: d.conversation_id,
          p_message: d.message_id,
          p_body: body,
          p_stop: stop,
          p_summary: answer.resumo.replaceAll("\u0000", "").trim() || null,
          p_name: answer.nome.replaceAll("\u0000", "").trim() || null,
          p_question: openQuestion(answer),
        });
        if (saveError) throw new Error(`save_${saveError.code}`);
      } catch (e) {
        // Fica reservada por 2 minutos e tenta de novo; na terceira falha a conversa fica para a equipe.
        console.error("ai_reply_failed", e instanceof Anthropic.APIError ? `api_${e.status}` : (e as Error).message.slice(0, 80));
      }
    }),
  );
}
