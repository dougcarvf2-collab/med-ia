import { deleteFaq, dismissQuestion, saveAssistant, saveFaq } from "./actions";
import { FAQ_MAX, REASON_TITLE } from "./first-contact";
import type { AssistantSettings, FaqRow, QuestionRow, Report } from "./queries";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { FormField, Input, NativeSelect, Textarea } from "@/shared/ui/input";
import { StatCard, StatGrid } from "@/shared/ui/page-parts";

const INFO_EXAMPLE = `Endereço e como chegar:
Especialidades e profissionais:
Dias e horários de consulta:
Convênios aceitos:
Valor da consulta particular e formas de pagamento:
O que levar no dia:`;

/** Configuração da assistente: ligar, horários, informações da clínica e consumo do mês. */
export function AssistantCard({
  settings: s,
  ready,
  usage,
}: {
  settings: AssistantSettings;
  ready: boolean;
  usage: { replies: number; cost: number };
}) {
  const number = (name: keyof AssistantSettings, label: string, min: number, max: number) => (
    <FormField label={label}>
      <Input type="number" name={name} min={min} max={max} defaultValue={String(s[name])} key={String(s[name])} />
    </FormField>
  );
  return (
    <Card id="assistente" className="scroll-mt-20">
      <CardHeader
        title="Configuração"
        action={<Badge tone={s.enabled ? "ok" : "wa"}>{s.enabled ? "Ligada" : "Desligada"}</Badge>}
      />
      <CardContent>
        <p className="text-muted-foreground">
          Recebe quem escreve, tira dúvidas com as informações cadastradas e anota pedidos de horário, com um resumo
          para a equipe. Não marca consulta. Assunto de saúde, urgência ou reclamação vai sempre para a equipe.
        </p>
        {!ready && (
          <Alert tone="err" role="status">
            Para ligar, falta a chave da Anthropic. Crie em{" "}
            <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">
              platform.claude.com
            </a>{" "}
            e cadastre na Vercel como ANTHROPIC_API_KEY, em Settings › Environment Variables. Depois, publique de novo.
          </Alert>
        )}
        <Form action={saveAssistant} submit="Salvar assistente">
          <label className="flex items-center gap-2.5 font-medium">
            <input type="checkbox" name="enabled" defaultChecked={s.enabled} key={String(s.enabled)} className="size-4 accent-primary" />
            Assistente ligada
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Como ela responde">
              <NativeSelect name="mode" defaultValue={s.mode}>
                <option value="sugerir">Sugerir: a equipe aprova antes</option>
                <option value="automatico">Automático: envia sozinha</option>
              </NativeSelect>
            </FormField>
            <FormField label="Quem ela atende">
              <NativeSelect name="audience" defaultValue={s.audience}>
                <option value="todos">Todos os contatos</option>
                <option value="primeiro">Só quem escreve pela primeira vez</option>
              </NativeSelect>
            </FormField>
            <FormField label="Nome da assistente">
              <Input name="assistant_name" maxLength={40} defaultValue={s.assistant_name} key={s.assistant_name} />
            </FormField>
            {number("resume_hours", "Volta após a equipe parar por (horas)", 1, 168)}
            {number("wait_minutes", "No automático, esperar a equipe por (minutos)", 1, 60)}
            {number("open_hour", "Equipe atende a partir das (hora)", 0, 23)}
            {number("close_hour", "Até as (hora)", 1, 24)}
          </div>
          <label className="flex items-center gap-2.5">
            <input type="checkbox" name="weekend" defaultChecked={s.weekend} key={String(s.weekend)} className="size-4 accent-primary" />
            A equipe também atende sábado e domingo
          </label>
          <p className="text-xs text-muted-foreground">
            No automático, fora desse horário ela responde em cerca de 20 segundos. Com todos os contatos, as mensagens de
            família e amigos que escreverem para este número também passam pela IA: na conversa, use Parar para deixar a
            pessoa de fora.
          </p>
          <FormField label="Informações da clínica que ela pode usar">
            <Textarea
              name="clinic_info"
              rows={9}
              maxLength={6000}
              defaultValue={s.clinic_info || INFO_EXAMPLE}
              key={s.clinic_info}
            />
          </FormField>
          {number("monthly_limit", "Máximo de respostas por mês", 1, 20000)}
        </Form>
        <p className="text-xs text-muted-foreground">
          Neste mês: {usage.replies.toLocaleString("pt-BR")} respostas, cerca de US${" "}
          {usage.cost.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}. As mensagens
          dessas conversas são enviadas à Anthropic, que fornece a IA: informe isso no aviso de privacidade da clínica.
        </p>
      </CardContent>
    </Card>
  );
}

const percent = (part: number, total: number) => (total ? `${Math.round((part / total) * 100)}%` : "—");

/** Resultado dos últimos 30 dias: quanto a assistente resolveu e por que passou para a equipe. */
export function ReportSection({ report: r }: { report: Report }) {
  const approved = (r.suggestions.enviada ?? 0) + (r.suggestions.editada ?? 0);
  const decided = approved + (r.suggestions.descartada ?? 0);
  const reasons = Object.entries(r.reasons).sort((a, b) => b[1] - a[1]);
  return (
    <section aria-label="Resultado dos últimos 30 dias" className="flex flex-col gap-3">
      <StatGrid>
        <StatCard label="Conversas atendidas" value={r.sessions} note="em 30 dias" icon="chats" />
        <StatCard label="Resolvidas sem a equipe" value={percent(r.alone, r.done)} note={`${r.alone} de ${r.done}`} icon="check" tone="ok" />
        <StatCard
          label="Sugestões enviadas sem mudar"
          value={percent(r.suggestions.enviada ?? 0, decided)}
          note={`${r.suggestions.enviada ?? 0} de ${decided}`}
          icon="send"
          tone="in"
        />
      </StatGrid>
      {reasons.length > 0 && (
        <Card>
          <CardHeader title="Por que passou para a equipe" />
          <CardContent>
            <ul className="flex flex-col divide-y">
              {reasons.map(([k, n]) => (
                <li key={k} className="flex justify-between gap-3 py-2">
                  {REASON_TITLE[k] ?? k} <b className="font-semibold tabular-nums">{n}</b>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">
        Resolvida: a assistente respondeu e ninguém da equipe precisou escrever nas 24 horas seguintes.
      </p>
    </section>
  );
}

/** O que perguntaram e não tinha resposta: responder aqui já cadastra a pergunta. */
export function QuestionsCard({ items }: { items: QuestionRow[] }) {
  return (
    <Card>
      <CardHeader title="Perguntas sem resposta" description="Responda uma vez e a assistente passa a usar." />
      <CardContent>
        <ul className="flex flex-col divide-y" aria-label="Perguntas sem resposta">
          {items.map((q) => (
            <li key={q.id} className="flex items-start gap-2 py-2">
              <details className="min-w-0 flex-1">
                <summary className="py-1.5 [overflow-wrap:anywhere] marker:text-muted-foreground">
                  {q.question} {q.times > 1 && <span className="text-muted-foreground">({q.times} vezes)</span>}
                </summary>
                <Form action={saveFaq} submit="Salvar resposta" size="sm" className="flex flex-col gap-3 py-3">
                  <input type="hidden" name="from" value={q.id} />
                  <FaqFields question={q.question} />
                </Form>
              </details>
              <form action={dismissQuestion}>
                <input type="hidden" name="id" value={q.id} />
                <Button variant="ghost" size="sm" type="submit">
                  Dispensar
                </Button>
              </form>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function FaqFields({ question, answer }: { question?: string; answer?: string }) {
  return (
    <>
      <FormField label="Pergunta">
        <Input name="question" maxLength={200} defaultValue={question} key={question} placeholder="Tem estacionamento?" />
      </FormField>
      <FormField label="Resposta">
        <Textarea name="answer" rows={2} maxLength={500} defaultValue={answer} key={answer} />
      </FormField>
    </>
  );
}

export function FaqCard({ items }: { items: FaqRow[] }) {
  return (
    <Card>
      <CardHeader
        title="Perguntas e respostas"
        description="Só assuntos administrativos. A assistente responde com o que estiver aqui."
        action={
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {items.length} de {FAQ_MAX}
          </span>
        }
      />
      <CardContent>
        {items.length > 0 && (
          <ul className="flex flex-col divide-y" aria-label="Perguntas cadastradas">
            {items.map((f) => (
              <li key={f.id} className="flex items-start gap-2 py-2">
                <details className="min-w-0 flex-1">
                  <summary className="py-1.5 [overflow-wrap:anywhere] marker:text-muted-foreground">
                    <span className={f.active ? "font-medium" : "font-medium text-muted-foreground line-through"}>{f.question}</span>
                    {!f.active && <span className="text-muted-foreground"> (desligada)</span>}
                  </summary>
                  <Form action={saveFaq} submit="Salvar" size="sm" className="flex flex-col gap-3 py-3">
                    <input type="hidden" name="id" value={f.id} />
                    <FaqFields question={f.question} answer={f.answer} />
                    <label className="flex items-center gap-2.5 text-[13px]">
                      <input type="checkbox" name="active" defaultChecked={f.active} key={String(f.active)} className="size-4 accent-primary" />
                      A assistente pode usar
                    </label>
                  </Form>
                </details>
                <form action={deleteFaq}>
                  <input type="hidden" name="id" value={f.id} />
                  <Button variant="ghost" size="sm" type="submit" aria-label={`Apagar: ${f.question}`}>
                    Apagar
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <Form action={saveFaq} submit="Adicionar pergunta" variant="secondary">
          <FaqFields />
        </Form>
      </CardContent>
    </Card>
  );
}
