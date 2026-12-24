import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { listTags } from "@/modules/crm/queries";
import { CONTACT_STATUS, STATUS_LABEL } from "@/modules/crm/schema";
import { createCampaign } from "@/modules/campanhas/actions";
import { today } from "@/modules/agenda/schema";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { whatsappChannel } from "@/modules/whatsapp/channel";
import { listLabels } from "@/modules/whatsapp/labels";
import { TagDot } from "@/shared/ui/badge";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { Icon } from "@/shared/ui/icons";
import { FormField, Input, NativeSelect, Textarea } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Nova campanha" };

export default async function NewCampaignPage() {
  const s = await requireOrgSession("campaigns:manage");
  const [tags, wa] = await Promise.all([listTags(s.org.id), whatsappChannel(createAdminClient(), s.org.id)]);
  const web = wa.channel === "web";
  // Com o número conectado pelo servidor, o público vem das etiquetas do celular, não das do MED.IA.
  const labels = web && wa.web?.mode === "servidor" ? await listLabels(createAdminClient(), s.org.id) : null;
  const tips = [
    web
      ? `Sai uma mensagem a cada 30 a 60 segundos, até 200 por dia${labels ? "" : ", com o Chrome da extensão aberto"}. O WhatsApp proíbe envio em massa por esse caminho e pode bloquear o número: use listas pequenas.`
      : "Crie e aprove o modelo no WhatsApp Manager da Meta. Fora da janela de 24h, o WhatsApp só aceita modelos aprovados.",
    "Envie só para quem autorizou receber mensagens da clínica (LGPD e regras da Meta).",
    "Assuntos administrativos: retorno, confirmação, avisos. Nunca orientação clínica.",
    "Quem responder SAIR ou PARAR deixa de receber campanhas automaticamente.",
  ];

  return (
    <>
      <PageHeader title="Nova campanha" back={{ href: "/campanhas", label: "Campanhas" }} />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardContent>
            <Form action={createCampaign} submit="Salvar campanha">
              <FormField label="Nome da campanha">
                <Input name="name" placeholder="Ex.: Lembrete de retorno de dezembro" maxLength={120} />
              </FormField>

              <fieldset className="flex flex-col gap-4 border-t pt-5">
                <legend className="float-left w-full text-base font-semibold">
                  {web ? "Mensagem" : "Mensagem (modelo da Meta)"}
                </legend>
                {!web && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Nome do modelo">
                      <Input
                        name="templateName"
                        placeholder="lembrete_retorno"
                        className="font-mono"
                        autoComplete="off"
                      />
                    </FormField>
                    <FormField label="Idioma">
                      <NativeSelect name="templateLang" defaultValue="pt_BR">
                        <option value="pt_BR">Português (Brasil)</option>
                        <option value="en_US">Inglês (EUA)</option>
                        <option value="es">Espanhol</option>
                      </NativeSelect>
                    </FormField>
                  </div>
                )}
                <FormField label={web ? "Texto da mensagem" : "Texto do modelo (igual ao aprovado na Meta)"}>
                  <Textarea
                    name="bodyPreview"
                    rows={4}
                    maxLength={1024}
                    defaultValue="Olá, {{1}}! Aqui é da clínica. Está na hora de agendar o seu retorno. Responda esta mensagem para escolher um horário. Para não receber mais avisos, responda SAIR."
                  />
                </FormField>
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="size-4 shrink-0 accent-primary" name="usesName" defaultChecked />{" "}
                  Usar o primeiro nome do contato no {"{{1}}"}
                </label>
              </fieldset>

              <fieldset className="flex flex-col gap-4 border-t pt-5">
                <legend className="float-left w-full text-base font-semibold">Quem recebe</legend>
                <p className="text-xs text-muted-foreground">
                  Sem nada marcado, vai para todos os contatos. Quem pediu para não receber fica de fora
                  sempre. Quem só está na agenda do celular e nunca conversou recebe apenas por etiqueta.
                </p>
                <div className="flex flex-wrap gap-2">
                  {CONTACT_STATUS.map((k) => (
                    <label
                      key={k}
                      className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border bg-card px-3 text-[13px] font-medium transition-colors hover:bg-accent has-checked:border-primary has-checked:bg-brand-soft has-checked:text-primary"
                    >
                      <input type="checkbox" className="size-4 shrink-0 accent-primary" name="statuses" value={k} />{" "}
                      {STATUS_LABEL[k]}
                    </label>
                  ))}
                </div>
                {labels && (
                  <>
                    <p className="text-xs text-muted-foreground">
                      E que tenham, no WhatsApp do celular, alguma destas etiquetas ou listas:
                    </p>
                    {labels.length === 0 ? (
                      <p className="text-[13px]">
                        Nenhuma etiqueta encontrada no WhatsApp. Crie no celular, espere um minuto e atualize esta página.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {labels.map((l) => (
                          <label
                            key={l.id}
                            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border bg-card px-3 text-[13px] font-medium transition-colors hover:bg-accent has-checked:border-primary has-checked:bg-brand-soft has-checked:text-primary"
                          >
                            <input
                              type="checkbox"
                              className="size-4 shrink-0 accent-primary"
                              name="labelIds"
                              value={l.id}
                            />
                            {l.name}
                            <span className="text-muted-foreground tabular-nums">{l.people}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    {labels.some((l) => l.unresolved > 0) && (
                      <p className="text-xs text-muted-foreground">
                        Conversas etiquetadas em que o WhatsApp ainda não informou o telefone:{" "}
                        {labels.reduce((n, l) => n + l.unresolved, 0)}. Ficam de fora até a pessoa mandar mensagem.
                      </p>
                    )}
                  </>
                )}
                {!labels && tags.length > 0 && (
                  <>
                    <p className="text-xs text-muted-foreground">E que tenham alguma destas etiquetas:</p>
                    <div className="flex flex-wrap gap-2">
                      {tags.map((t) => (
                        <label
                          key={t.id}
                          className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border bg-card px-3 text-[13px] font-medium transition-colors hover:bg-accent has-checked:border-primary has-checked:bg-brand-soft has-checked:text-primary"
                        >
                          <input
                            type="checkbox"
                            className="size-4 shrink-0 accent-primary"
                            name="tagIds"
                            value={t.id}
                          />
                          <TagDot color={t.color} /> {t.name}
                        </label>
                      ))}
                    </div>
                  </>
                )}
              </fieldset>

              <fieldset className="flex flex-col gap-4 border-t pt-5">
                <legend className="float-left w-full text-base font-semibold">Agendar (opcional)</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Data">
                    <Input name="scheduleDay" type="date" min={today()} />
                  </FormField>
                  <FormField label="Hora">
                    <Input name="scheduleTime" type="time" step={300} />
                  </FormField>
                </div>
                {web && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="size-4 shrink-0 accent-primary" name="dayOnly" defaultChecked />{" "}
                    Enviar só das 8h às 20h
                  </label>
                )}
                <p className="text-xs text-muted-foreground">
                  Sem data, a campanha fica como rascunho e você dispara quando quiser.
                </p>
              </fieldset>
            </Form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Antes de disparar" />
          <CardContent>
            <ul className="flex flex-col gap-3 text-[13px]">
              {tips.map((t) => (
                <li key={t} className="flex gap-2.5">
                  <Icon name="check" size={16} className="mt-0.5 shrink-0 text-primary" />
                  {t}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
