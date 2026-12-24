"use client";

import { useState } from "react";
import { CONTACT_STATUS, STATUS_LABEL } from "@/modules/crm/schema";
import type { Tag } from "@/modules/crm/queries";
import { FormField, Input, NativeSelect, Textarea } from "@/shared/ui/input";
import { ON_APPOINTMENT, ON_APPOINTMENT_LABEL, RULE_KIND, RULE_KIND_LABEL, type Rule, type RuleDraft, type RuleKind } from "./schema";

export type RuleOptions = {
  tags: Tag[];
  labels: { id: string; name: string }[];
  members: { id: string; name: string }[];
};

const statusOptions = CONTACT_STATUS.map((k) => (
  <option key={k} value={k}>
    {STATUS_LABEL[k]}
  </option>
));

/** Campos da automação: o gatilho escolhido decide quais aparecem. */
export function RuleFields({ rule, tags, labels, members }: { rule: RuleDraft | Rule } & RuleOptions) {
  const [kind, setKind] = useState<RuleKind>(rule.kind);
  const fields = kind === "agendamento" ? "{nome}, {clinica}, {dia} e {hora}" : "{nome} e {clinica}";
  return (
    <>
      <FormField label="Nome da automação" hint="só a equipe vê">
        <Input name="name" maxLength={80} defaultValue={rule.name ?? ""} />
      </FormField>

      <fieldset className="flex flex-col gap-4 border-t pt-5">
        <legend className="float-left w-full text-base font-semibold">Quando</legend>
        <FormField label="Começa quando">
          {/* Sem defaultValue: a troca do gatilho não pode recriar o campo. */}
          <NativeSelect name="kind" value={kind} onChange={(e) => setKind(e.target.value as RuleKind)}>
            {RULE_KIND.map((k) => (
              <option key={k} value={k}>
                {RULE_KIND_LABEL[k]}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        {kind === "agendamento" && (
          <FormField label="O que acontece com o horário">
            <NativeSelect name="on_appointment" defaultValue={rule.on_appointment ?? "marcado"}>
              {ON_APPOINTMENT.map((k) => (
                <option key={k} value={k}>
                  {ON_APPOINTMENT_LABEL[k]}
                </option>
              ))}
            </NativeSelect>
          </FormField>
        )}
        {kind === "status" && (
          <FormField label="Nova situação do contato">
            <NativeSelect name="on_status" defaultValue={rule.on_status ?? "em_atendimento"}>
              {statusOptions}
            </NativeSelect>
          </FormField>
        )}
        {kind === "etiqueta" && (
          <FormField label="Etiqueta">
            <NativeSelect name="label" defaultValue={rule.label_id ? `wa:${rule.label_id}` : (rule.tag_id ?? "")}>
              <option value="">Escolha a etiqueta</option>
              {labels.length > 0 && (
                <optgroup label="Etiquetas do WhatsApp">
                  {labels.map((l) => (
                    <option key={l.id} value={`wa:${l.id}`}>
                      {l.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {tags.length > 0 && (
                <optgroup label="Etiquetas do MED.IA">
                  {tags.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </NativeSelect>
          </FormField>
        )}
        {kind === "sem_resposta" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Horas sem resposta">
              <Input name="wait_hours" type="number" min={1} max={168} defaultValue={rule.wait_hours ?? 24} />
            </FormField>
            <FormField label="Só para contatos em">
              <NativeSelect name="only_status" defaultValue={rule.only_status ?? ""}>
                <option value="">Qualquer situação</option>
                {statusOptions}
              </NativeSelect>
            </FormField>
          </div>
        )}
        {kind === "palavra" && (
          <FormField label="Palavras ou frases" hint="separe com vírgula">
            <Input name="keywords" defaultValue={rule.keywords?.join(", ") ?? ""} placeholder="endereço, onde fica" />
          </FormField>
        )}
        {kind === "primeira" && (
          <FormField label="Para quem">
            <NativeSelect name="new_only" defaultValue={rule.new_only === false ? "nao" : "sim"}>
              <option value="sim">Só quem nunca falou com a clínica</option>
              <option value="nao">Todos, depois de 12 horas sem conversa</option>
            </NativeSelect>
          </FormField>
        )}
        <p className="text-xs text-muted-foreground">{NOTE[kind]}</p>
      </fieldset>

      <fieldset className="flex flex-col gap-4 border-t pt-5">
        <legend className="float-left w-full text-base font-semibold">O que fazer</legend>
        <FormField label="Mandar esta mensagem" hint={`pode usar ${fields}`}>
          <Textarea name="message" rows={4} maxLength={1000} defaultValue={rule.message ?? ""} />
        </FormField>
        <p className="text-xs text-muted-foreground">
          Só assuntos administrativos, nunca orientação de saúde. Quem respondeu SAIR não recebe.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label="Pôr a etiqueta">
            <NativeSelect name="add_tag_id" defaultValue={rule.add_tag_id ?? ""}>
              <option value="">Nenhuma</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Mudar a situação para">
            <NativeSelect name="set_status" defaultValue={rule.set_status ?? ""}>
              <option value="">Não mudar</option>
              {statusOptions}
            </NativeSelect>
          </FormField>
          <FormField label="Passar a conversa para">
            <NativeSelect name="assign_to" defaultValue={rule.assign_to ?? ""}>
              <option value="">Ninguém</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </NativeSelect>
          </FormField>
        </div>
      </fieldset>
    </>
  );
}

const NOTE: Record<RuleKind, string> = {
  agendamento:
    "Espera 1 minuto e confere se o horário continua assim, para dar tempo de corrigir um clique errado. Sai das 8h às 20h; o que muda de noite sai de manhã.",
  status:
    "Vale para mudança feita pela equipe e pelo próprio sistema: quem é Novo ou Inativo e escreve passa para Em atendimento, horário marcado passa para Agendado e horário concluído passa para Paciente. Espera 1 minuto e confere de novo. Uma vez por dia para cada pessoa, das 8h às 20h.",
  etiqueta: "Só quem ganhar a etiqueta depois que a automação for ligada, uma vez por pessoa, das 8h às 20h.",
  sem_resposta:
    "Conta a partir da última mensagem da clínica em uma conversa aberta. Não vale para quem já tem horário marcado. Sai das 8h às 20h.",
  palavra: "Responde na hora, a qualquer hora. Não responde se a equipe escreveu na última hora.",
  primeira: "Responde na hora, a qualquer hora. Não responde se a equipe escreveu na última hora.",
};
