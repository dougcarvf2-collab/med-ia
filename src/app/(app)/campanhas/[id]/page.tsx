import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgSession } from "@/core/auth/session";
import { listTags } from "@/modules/crm/queries";
import { STATUS_LABEL, formatPhone } from "@/modules/crm/schema";
import { RECIPIENTS_PAGE, estimateAudience, getCampaign } from "@/modules/campanhas/queries";
import { cancelCampaign, deleteCampaign, sendNextBatch, startCampaign } from "@/modules/campanhas/actions";
import {
  CAMPAIGN_STATUS_LABEL,
  CAMPAIGN_STATUS_TONE,
  RECIPIENT_LABEL,
  audienceOf,
  renderBody,
} from "@/modules/campanhas/schema";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { listLabels } from "@/modules/whatsapp/labels";
import { Alert } from "@/shared/ui/alert";
import { Badge, TagBadge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { Icon } from "@/shared/ui/icons";
import { BackLink, Pager, StatCard, StatGrid } from "@/shared/ui/page-parts";
import { Table, Td, Th, Tr } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Campanha" };

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const DELIVERY: Record<string, string> = { sent: "Enviada", delivered: "Entregue", read: "Lida", failed: "Falhou" };
const REC_TONE: Record<string, string> = { pendente: "", enviada: "ok", falhou: "er", ignorada: "" };

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const s = await requireOrgSession("campaigns:manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const data = await getCampaign(s.org.id, id, page);
  if (!data) notFound();
  const { campaign: c, recipients, recipientsTotal, delivered, read } = data;
  const editable = c.status === "rascunho" || c.status === "agendada";
  const aud = audienceOf(c.audience);
  const [estimate, tags, labels] = await Promise.all([
    editable ? estimateAudience(s.org.id, c.audience) : Promise.resolve(null),
    listTags(s.org.id),
    aud.labelIds ? listLabels(createAdminClient(), s.org.id) : [],
  ]);
  const tagNames = tags.filter((t) => aud.tagIds?.includes(t.id));
  const pages = Math.max(1, Math.ceil(recipientsTotal / RECIPIENTS_PAGE));
  const pct = (n: number) => (c.sent ? Math.round((n / c.sent) * 100) : 0);

  const inlineForm = "flex max-w-80 flex-col items-end gap-2";

  return (
    <>
      <BackLink href="/campanhas" label="Campanhas" />
      <Card>
        <CardContent className="gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1 className="font-display text-[26px] leading-8 font-semibold tracking-tight">{c.name}</h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge tone={CAMPAIGN_STATUS_TONE[c.status]}>{CAMPAIGN_STATUS_LABEL[c.status]}</Badge>
              <span>{c.channel === "web" ? "WhatsApp Web" : `${c.template_name} · ${c.template_lang}`}</span>
              {c.status === "agendada" && c.scheduled_at && <span>Envio em {fmt(c.scheduled_at)}</span>}
              {c.finished_at && c.status === "concluida" && <span>Concluída em {fmt(c.finished_at)}</span>}
            </div>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            {editable && (
              <Form action={startCampaign} submit="Disparar agora" className={inlineForm}>
                <input type="hidden" name="id" value={c.id} />
              </Form>
            )}
            {c.status === "enviando" && c.channel === "cloud" && (
              <Form action={sendNextBatch} submit="Enviar próximo lote" className={inlineForm}>
                <input type="hidden" name="id" value={c.id} />
              </Form>
            )}
            {(editable || c.status === "enviando") && (
              <form action={cancelCampaign}>
                <input type="hidden" name="id" value={c.id} />
                <Button variant="destructive" type="submit">
                  Cancelar
                </Button>
              </form>
            )}
            {(c.status === "rascunho" || c.status === "cancelada") && (
              <form action={deleteCampaign}>
                <input type="hidden" name="id" value={c.id} />
                <Button variant="ghost" size="icon" type="submit" aria-label="Excluir campanha">
                  <Icon name="trash" />
                </Button>
              </form>
            )}
          </div>
        </CardContent>
      </Card>

      {c.channel === "web" && c.status === "enviando" && (
        <Alert tone="ok" role="status">
          Enviando uma mensagem a cada 30 a 60 segundos, até 200 por dia{c.day_only ? ", das 8h às 20h" : ""}. Se o
          WhatsApp da clínica desconectar, o envio para e continua de onde parou.
        </Alert>
      )}

      <StatGrid>
        {editable ? (
          <StatCard label="Vão receber (hoje)" value={estimate} icon="users" />
        ) : (
          <>
            <StatCard label="Enviadas" value={c.sent} note={`de ${c.total}`} icon="send" />
            <StatCard label="Entregues" value={delivered} note={`${pct(delivered)}%`} icon="check" tone="in" />
            <StatCard label="Lidas" value={read} note={`${pct(read)}%`} icon="chat" tone="ok" />
            <StatCard label="Falhas e ignoradas" value={c.failed + c.skipped} icon="alert" tone="er" />
          </>
        )}
      </StatGrid>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="overflow-hidden">
          <CardHeader
            title="Destinatários"
            action={<span className="text-[13px] text-muted-foreground tabular-nums">{recipientsTotal || "—"}</span>}
            className="pb-4"
          />
          {recipients.length === 0 ? (
            <p className="px-5 pb-5 text-muted-foreground">
              {editable
                ? "A lista é montada no momento do disparo, com os contatos que atendem ao público."
                : "Nenhum destinatário."}
            </p>
          ) : (
            <Table className="border-t">
              <thead>
                <tr>
                  <Th>Contato</Th>
                  <Th className="hidden md:table-cell">Telefone</Th>
                  <Th>Situação</Th>
                </tr>
              </thead>
              <tbody>
                {recipients.map((r) => (
                  <Tr key={r.id}>
                    <Td>
                      {r.contact ? (
                        <Link href={`/contatos/${r.contact.id}`} className="font-medium hover:text-primary">
                          {r.contact.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td className="hidden whitespace-nowrap tabular-nums md:table-cell">
                      {r.contact ? formatPhone(r.contact.phone) : ""}
                    </Td>
                    <Td>
                      <Badge tone={REC_TONE[r.status]}>
                        {r.status === "enviada" && r.delivery
                          ? (DELIVERY[r.delivery] ?? "Enviada")
                          : RECIPIENT_LABEL[r.status]}
                      </Badge>
                      {r.error && <div className="mt-1 text-xs text-muted-foreground">{r.error}</div>}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
          <Pager page={page} pages={pages} href={(n) => `/campanhas/${c.id}?page=${n}`} />
        </Card>

        <aside className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Mensagem" description='Prévia com o nome de exemplo "Mariana".' />
            <CardContent>
              <div className="rounded-xl bg-muted p-4">
                <div className="rounded-2xl rounded-bl-md bg-card px-3.5 py-2.5 whitespace-pre-wrap shadow-xs">
                  {renderBody(c.body_preview, "Mariana Costa", c.uses_name)}
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader title="Público" description="Quem pediu para não receber fica sempre de fora." />
            <CardContent className="gap-3">
              <p>{aud.statuses?.length ? aud.statuses.map((k) => STATUS_LABEL[k]).join(", ") : "Todas as situações"}</p>
              {aud.labelIds && (
                <div className="flex flex-wrap items-center gap-1">
                  <span>No WhatsApp:</span>
                  {aud.labelIds.map((id) => (
                    <TagBadge key={id} color="gray">
                      {labels.find((l) => l.id === id)?.name ?? "Etiqueta que não existe mais"}
                    </TagBadge>
                  ))}
                </div>
              )}
              {tagNames.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {tagNames.map((t) => (
                    <TagBadge key={t.id} color={t.color}>
                      {t.name}
                    </TagBadge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </>
  );
}
