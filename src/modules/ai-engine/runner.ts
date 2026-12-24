import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { AGENT, MODEL, answerSchema, costUsd, emergency, finalReply, systemPrompt, type Answer, type Settings } from "./first-contact";

type Admin = ReturnType<typeof createAdminClient>;

/** A chave da Anthropic fica só na Vercel (ANTHROPIC_API_KEY). Sem ela, a assistente não liga. */
export const aiReady = () => Boolean(process.env.ANTHROPIC_API_KEY);

/** Contexto limitado: só o fim da conversa. */
const HISTORY = 20;
const MESSAGE_CHARS = 1000;

async function write(db: Admin, org: string, clinic: string, s: Settings, conv: string): Promise<Answer> {
  const { data, error } = await db
    .from("messages")
    .select("direction,body")
    .eq("conversation_id", conv)
    .neq("direction", "system")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(HISTORY);
  if (error) throw new Error("history_failed");
  const rows = data as { direction: string; body: string | null }[];
  const lastAi = rows.findIndex((m) => m.direction === "out");
  const news = lastAi < 0 ? rows : rows.slice(0, lastAi);
  const urgent = emergency(news.map((m) => m.body ?? "").join("\n"));
  if (urgent) return urgent;

  const messages = rows.reverse().map((m) => ({
    role: m.direction === "in" ? ("user" as const) : ("assistant" as const),
    content: (m.body ?? "").slice(0, MESSAGE_CHARS) || "[mensagem sem texto]",
  }));
  while (messages[0]?.role === "assistant") messages.shift();
  const r = await new Anthropic({ maxRetries: 1, timeout: 20_000 }).messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: systemPrompt(s, clinic, new Date()),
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

/** Responde quem está esperando o primeiro contato. Chamada a cada troca com o WhatsApp; sem fila, não faz nada. */
export async function answerFirstContacts(db: Admin, org: string) {
  if (!aiReady()) return;
  const { data, error } = await db.rpc("claim_ai_conversations", { p_org: org, p_limit: 3 });
  if (error) return console.error("ai_claim_failed", error.code);
  const due = (data ?? []) as { conversation_id: string; message_id: number; replies: number }[];
  if (!due.length) return;
  const { data: s } = await db
    .from("ai_settings")
    .select("assistant_name,clinic_info,open_hour,close_hour,weekend,organizations!inner(name)")
    .eq("organization_id", org)
    .maybeSingle();
  if (!s) return;
  const clinic = (s.organizations as unknown as { name: string }).name;
  await Promise.all(
    due.map(async (d) => {
      try {
        const answer = await write(db, org, clinic, s, d.conversation_id);
        const { body, stop } = finalReply(answer, s, clinic, d.replies);
        const { error: saveError } = await db.rpc("finish_ai_reply", {
          p_conv: d.conversation_id,
          p_message: d.message_id,
          p_body: body,
          p_stop: stop,
          p_summary: answer.resumo.replaceAll("\u0000", "").trim() || null,
          p_name: answer.nome.replaceAll("\u0000", "").trim() || null,
        });
        if (saveError) throw new Error(`save_${saveError.code}`);
      } catch (e) {
        // Fica reservada por 2 minutos e tenta de novo; na terceira falha a conversa fica para a equipe.
        console.error("ai_reply_failed", e instanceof Anthropic.APIError ? `api_${e.status}` : (e as Error).message.slice(0, 80));
      }
    }),
  );
}
