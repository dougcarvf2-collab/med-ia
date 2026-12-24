import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgSession } from "@/core/auth/session";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { listLabels } from "@/modules/whatsapp/labels";
import { can } from "@/core/permissions";
import { cancelContactDeletion, requestContactDeletion } from "@/core/privacy/actions";
import { WAIT_DAYS, shortDate } from "@/core/privacy/schema";
import { addNote, addTag, removeTag, setContactStatus, updateContact } from "@/modules/crm/actions";
import { describeEvent } from "@/modules/crm/events";
import { getContact } from "@/modules/crm/queries";
import { contactAppointments } from "@/modules/agenda/queries";
import { setOptOut } from "@/modules/campanhas/actions";
import { APPT_KIND_LABEL, APPT_STATUS_LABEL, APPT_STATUS_TONE, dayLabel, dayOf, timeOf } from "@/modules/agenda/schema";
import { openConversationFor } from "@/modules/atendimento/queries";
import {
  CONTACT_STATUS,
  STATUS_LABEL,
  TAG_COLORS,
  formatPhone,
} from "@/modules/crm/schema";
import { ContactFields, StatusBadge } from "@/modules/crm/ui/contact-fields";
import { Alert } from "@/shared/ui/alert";
import { Avatar } from "@/shared/ui/avatar";
import { Badge, TagBadge, WhatsAppLabelBadge } from "@/shared/ui/badge";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { cn } from "@/shared/ui/cn";
import { Form } from "@/shared/ui/form";
import { Icon } from "@/shared/ui/icons";
import { FormField, Input, NativeSelect, Textarea } from "@/shared/ui/input";
import { BackLink } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Contato" };

const COLOR_LABEL: Record<(typeof TAG_COLORS)[number], string> = {
  teal: "Verde-petróleo",
  blue: "Azul",
  green: "Verde",
  amber: "Âmbar",
  red: "Vermelho",
  gray: "Cinza",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function ContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const s = await requireOrgSession("crm:view");
  const edit = can(s.role, "crm:edit");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await getContact(s.org.id, id);
  if (!data) notFound();
  const { contact: c, tags, events, labelIds } = data;
  const [labels, conversationId, appts] = await Promise.all([
    labelIds.length ? listLabels(createAdminClient(), s.org.id) : [],
    openConversationFor(s.org.id, c.id),
    contactAppointments(s.org.id, c.id),
  ]);
  const created = (await searchParams).criado === "1";

  return (
    <>
      <BackLink href="/contatos" label="Contatos" />
      <Card>
        <CardContent className="gap-5 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar name={c.name} size="lg" />
            <div className="flex min-w-0 flex-col gap-1.5">
              <h1 className="font-display text-[26px] leading-8 font-semibold tracking-tight [overflow-wrap:anywhere]">
                {c.name}
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground tabular-nums">{formatPhone(c.phone)}</span>
                <StatusBadge status={c.status} />
                {labels
                  .filter((l) => labelIds.includes(l.id))
                  .map((l) => (
                    <WhatsAppLabelBadge key={l.id}>{l.name}</WhatsAppLabelBadge>
                  ))}
                {tags.map((t) => (
                  <TagBadge key={t.id} color={t.color}>
                    {t.name}
                  </TagBadge>
                ))}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {edit && (
              <form action={setContactStatus} className="flex items-center gap-2">
                <input type="hidden" name="id" value={c.id} />
                <NativeSelect name="status" defaultValue={c.status} aria-label="Situação" wrapperClassName="w-44">
                  {CONTACT_STATUS.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_LABEL[st]}
                    </option>
                  ))}
                </NativeSelect>
                <Button variant="outline" type="submit">
                  Aplicar
                </Button>
              </form>
            )}
            {can(s.role, "agenda:edit") && (
              <Link className={buttonVariants({ variant: "outline" })} href={`/agenda/novo?contato=${c.id}`}>
                <Icon name="cal" /> Agendar
              </Link>
            )}
            {conversationId ? (
              <Link className={buttonVariants()} href={`/atendimento?aba=todas&c=${conversationId}`}>
                <Icon name="chat" /> Abrir conversa
              </Link>
            ) : (
              <a
                className={buttonVariants()}
                href={`https://wa.me/${c.phone}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="wa" /> WhatsApp
              </a>
            )}
          </div>
        </CardContent>
      </Card>

      {created && (
        <Alert role="status" tone="ok">
          Contato cadastrado.
        </Alert>
      )}
      {c.delete_after && (
        <Alert role="status" tone="err">
          Este contato será excluído em {shortDate(c.delete_after)}. Até lá, não recebe campanhas nem mensagens automáticas.
        </Alert>
      )}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-5">
          {edit && (
            <Card>
              <CardHeader title="Dados do contato" />
              <CardContent>
                <Form action={updateContact} submit="Salvar alterações">
                  <input type="hidden" name="id" value={c.id} />
                  <ContactFields v={c} />
                </Form>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader title="Histórico" />
            <CardContent className="gap-6">
              {edit && (
                <Form action={addNote} submit="Registrar anotação" variant="secondary">
                  <input type="hidden" name="contactId" value={c.id} />
                  <FormField label="Nova anotação" hint="sem dados clínicos">
                    <Textarea name="body" maxLength={1000} className="min-h-16" />
                  </FormField>
                </Form>
              )}
              <ul className="flex flex-col">
                {events.map((e) => (
                  <li key={e.id} className="group relative flex flex-col gap-0.5 pb-5 pl-7 last:pb-0">
                    <span
                      className="absolute top-4 bottom-0 left-[5px] w-px bg-border group-last:hidden"
                      aria-hidden="true"
                    />
                    <span
                      className={cn(
                        "absolute top-1 left-0 size-[11px] rounded-full border-2 bg-card",
                        e.kind === "note" ? "border-info" : "border-primary",
                      )}
                      aria-hidden="true"
                    />
                    <span className="font-medium">{describeEvent(e)}</span>
                    <span className="text-xs text-muted-foreground">
                      {when(e.created_at)}
                      {e.actor ? ` · ${e.actor}` : " · Sistema"}
                    </span>
                    {e.body && (
                      <span className="mt-1.5 rounded-lg bg-muted px-3 py-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
                        {e.body}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader
              title="Agenda"
              action={
                can(s.role, "agenda:edit") && (
                  <Link
                    href={`/agenda/novo?contato=${c.id}`}
                    className={buttonVariants({ variant: "ghost", size: "sm" })}
                  >
                    <Icon name="plus" size={16} /> Novo horário
                  </Link>
                )
              }
            />
            <CardContent className="pt-3">
              {appts.length === 0 ? (
                <p className="text-muted-foreground">Nenhum horário recente ou futuro.</p>
              ) : (
                <ul className="flex flex-col divide-y">
                  {appts.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 py-2.5">
                      <Link
                        href={`/agenda?dia=${dayOf(a.starts_at)}`}
                        className="shrink-0 text-[13px] font-medium tabular-nums hover:text-primary"
                      >
                        {dayLabel(dayOf(a.starts_at), { day: "2-digit", month: "2-digit" })} {timeOf(a.starts_at)}
                      </Link>
                      <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">
                        {APPT_KIND_LABEL[a.kind]}
                      </span>
                      <Badge tone={APPT_STATUS_TONE[a.status]}>{APPT_STATUS_LABEL[a.status]}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {edit && (
            <Card>
              <CardHeader title="Etiquetas" />
              <CardContent>
                {tags.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((t) => (
                      <form key={t.id} action={removeTag}>
                        <input type="hidden" name="contactId" value={c.id} />
                        <input type="hidden" name="tagId" value={t.id} />
                        <TagBadge color={t.color}>
                          {t.name}
                          <button
                            type="submit"
                            aria-label={`Tirar etiqueta ${t.name}`}
                            className="-mr-1 grid size-6 place-items-center rounded text-base leading-none hover:bg-foreground/10"
                          >
                            ×
                          </button>
                        </TagBadge>
                      </form>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted-foreground">Sem etiquetas.</p>
                )}
                <Form action={addTag} submit="Adicionar etiqueta" variant="secondary">
                  <input type="hidden" name="contactId" value={c.id} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Etiqueta">
                      <Input name="name" placeholder="Ex.: Retorno, Convênio" maxLength={40} autoComplete="off" />
                    </FormField>
                    <FormField label="Cor" hint="se for nova">
                      <NativeSelect name="color" defaultValue="teal">
                        {TAG_COLORS.map((col) => (
                          <option key={col} value={col}>
                            {COLOR_LABEL[col]}
                          </option>
                        ))}
                      </NativeSelect>
                    </FormField>
                  </div>
                </Form>
              </CardContent>
            </Card>
          )}

          {edit && (
            <Card>
              <CardHeader
                title="Campanhas"
                description={c.opt_out ? "Pediu para não receber campanhas." : "Pode receber campanhas da clínica."}
                className="pb-5"
                action={!c.delete_after && (
                  <form action={setOptOut}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="optOut" value={c.opt_out ? "false" : "true"} />
                    <Button variant="outline" size="sm" type="submit">
                      {c.opt_out ? "Voltar a receber" : "Não enviar campanhas"}
                    </Button>
                  </form>
                )}
              />
            </Card>
          )}

          {can(s.role, "privacy:manage") && (
            <Card>
              <CardHeader
                title="Cópia dos dados"
                description="Para quando a pessoa pedir o que a clínica guarda sobre ela; a lei dá até 15 dias. Leia antes de entregar: inclui as anotações da equipe."
              />
              <CardContent>
                {/* Link comum: o arquivo é baixado e o registro só acontece no clique. */}
                <a
                  href={`/contatos/${c.id}/exportar`}
                  download
                  className={buttonVariants({ variant: "outline", size: "sm", className: "self-start" })}
                >
                  Baixar cópia
                </a>
              </CardContent>
            </Card>
          )}

          {can(s.role, "crm:delete") && (
            <Card className="border-destructive/30">
              <CardHeader
                title="Excluir contato"
                description={
                  c.delete_after
                    ? `Marcada para ${shortDate(c.delete_after)}. Se cancelar, os envios continuam parados até você liberar em Campanhas.`
                    : `Apaga o contato, as conversas, os horários e o histórico no MED.IA depois de ${WAIT_DAYS} dias. As conversas no celular da clínica continuam lá.`
                }
              />
              <CardContent>
                {c.delete_after ? (
                  <Form key="cancelar" action={cancelContactDeletion} submit="Cancelar exclusão" variant="secondary" size="sm">
                    <input type="hidden" name="id" value={c.id} />
                  </Form>
                ) : (
                  <Form key="excluir" action={requestContactDeletion} submit="Marcar exclusão" variant="destructive" size="sm">
                    <input type="hidden" name="id" value={c.id} />
                  </Form>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
