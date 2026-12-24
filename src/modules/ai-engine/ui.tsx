import { saveAssistant } from "./actions";
import type { AssistantSettings } from "./queries";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { FormField, Input, Textarea } from "@/shared/ui/input";

const INFO_EXAMPLE = `Endereço e como chegar:
Especialidades e profissionais:
Dias e horários de consulta:
Convênios aceitos:
Valor da consulta particular e formas de pagamento:
O que levar no dia:`;

/** Assistente virtual do primeiro contato: ligar, horários, informações da clínica e consumo do mês. */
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
        title="Assistente virtual (IA)"
        action={<Badge tone={s.enabled ? "ok" : "wa"}>{s.enabled ? "Ligada" : "Desligada"}</Badge>}
      />
      <CardContent>
        <p className="text-muted-foreground">
          Responde só quem escreve pela primeira vez e ainda não foi atendido: se apresenta como assistente virtual,
          pergunta nome, motivo e preferência de dia, tira dúvidas com as informações abaixo e deixa um resumo para a
          equipe. Não marca consulta e não fala de saúde. Para quando alguém da equipe responde, por aqui ou pelo
          celular.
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
            <FormField label="Nome da assistente">
              <Input name="assistant_name" maxLength={40} defaultValue={s.assistant_name} key={s.assistant_name} />
            </FormField>
            {number("wait_minutes", "Esperar a equipe por (minutos)", 1, 60)}
            {number("open_hour", "Equipe atende a partir das (hora)", 0, 23)}
            {number("close_hour", "Até as (hora)", 1, 24)}
          </div>
          <label className="flex items-center gap-2.5">
            <input type="checkbox" name="weekend" defaultChecked={s.weekend} key={String(s.weekend)} className="size-4 accent-primary" />
            A equipe também atende sábado e domingo
          </label>
          <p className="text-xs text-muted-foreground">Fora desse horário ela responde em cerca de 20 segundos, sem esperar.</p>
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
