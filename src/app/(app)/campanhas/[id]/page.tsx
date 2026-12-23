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
import { Form } from "@/shared/ui/form";
import { Icon } from "@/shared/ui/icons";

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
  const [estimate, tags] = await Promise.all([
    editable ? estimateAudience(s.org.id, c.audience) : Promise.resolve(null),
    listTags(s.org.id),
  ]);
  const aud = audienceOf(c.audience);
  const tagNames = tags.filter((t) => aud.tagIds?.includes(t.id));
  const pages = Math.max(1, Math.ceil(recipientsTotal / RECIPIENTS_PAGE));
  const pct = (n: number) => (c.sent ? Math.round((n / c.sent) * 100) : 0);

  return (
    <>
      <div>
        <Link href="/campanhas" className="back">
          <Icon name="left" size={16} /> Campanhas
        </Link>
      </div>
      <section className="card head" style={{ alignItems: "center" }}>
        <div className="stack" style={{ gap: 6 }}>
          <h1>{c.name}</h1>
          <div className="row" style={{ gap: 8 }}>
            <span className={`badge ${CAMPAIGN_STATUS_TONE[c.status]}`}>{CAMPAIGN_STATUS_LABEL[c.status]}</span>
            <span className="mono small mut">
              {c.channel === "web" ? "WhatsApp Web" : `${c.template_name} · ${c.template_lang}`}
            </span>
            {c.status === "agendada" && c.scheduled_at && (
              <span className="small mut">Envio em {fmt(c.scheduled_at)}</span>
            )}
            {c.finished_at && c.status === "concluida" && (
              <span className="small mut">Concluída em {fmt(c.finished_at)}</span>
            )}
          </div>
        </div>
        <div className="row" style={{ gap: 8, alignItems: "flex-start" }}>
          {editable && (
            <Form action={startCampaign} submit="Disparar agora" className="stack inline-form">
              <input type="hidden" name="id" value={c.id} />
            </Form>
          )}
          {c.status === "enviando" && c.channel === "cloud" && (
            <Form action={sendNextBatch} submit="Enviar próximo lote" className="stack inline-form">
              <input type="hidden" name="id" value={c.id} />
            </Form>
          )}
          {(editable || c.status === "enviando") && (
            <form action={cancelCampaign}>
              <input type="hidden" name="id" value={c.id} />
              <button className="btn danger" type="submit">
                Cancelar
              </button>
            </form>
          )}
          {(c.status === "rascunho" || c.status === "cancelada") && (
            <form action={deleteCampaign}>
              <input type="hidden" name="id" value={c.id} />
              <button className="btn ghost" type="submit" aria-label="Excluir campanha">
                <Icon name="trash" size={16} />
              </button>
            </form>
          )}
        </div>
      </section>

      {c.channel === "web" && c.status === "enviando" && (
        <p className="msg ok" role="status">
          Enviando uma mensagem a cada 30 segundos, até 200 por dia. Deixe o WhatsApp Web aberto no computador com a
          extensão; se ele fechar, o envio para e continua de onde parou.
        </p>
      )}

      <div className="kpis">
        {editable ? (
          <div className="kpi">
            <span className="k-top">Vão receber (hoje)</span>
            <b>{estimate}</b>
          </div>
        ) : (
          <>
            <div className="kpi">
              <span className="k-top">Enviadas</span>
              <b>
                {c.sent}
                <small className="mut"> / {c.total}</small>
              </b>
            </div>
            <div className="kpi">
              <span className="k-top">Entregues</span>
              <b>
                {delivered}
                <small className="mut"> {pct(delivered)}%</small>
              </b>
            </div>
            <div className="kpi">
              <span className="k-top">Lidas</span>
              <b>
                {read}
                <small className="mut"> {pct(read)}%</small>
              </b>
            </div>
            <div className="kpi">
              <span className="k-top">Falhas e ignoradas</span>
              <b>{c.failed + c.skipped}</b>
            </div>
          </>
        )}
      </div>

      <div className="detail">
        <section className="card flush">
          <div className="card-h">
            <h2>Destinatários</h2>
            <span className="small mut">{recipientsTotal || "—"}</span>
          </div>
          {recipients.length === 0 ? (
            <p className="mut" style={{ padding: 20 }}>
              {editable
                ? "A lista é montada no momento do disparo, com os contatos que atendem ao público."
                : "Nenhum destinatário."}
            </p>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Contato</th>
                    <th className="hide-sm">Telefone</th>
                    <th>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {recipients.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.contact ? (
                          <Link href={`/contatos/${r.contact.id}`} className="appt-name">
                            {r.contact.name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="hide-sm mono" style={{ fontSize: 13 }}>
                        {r.contact ? formatPhone(r.contact.phone) : ""}
                      </td>
                      <td>
                        <span className={`badge ${REC_TONE[r.status] ?? ""}`}>
                          {r.status === "enviada" && r.delivery
                            ? (DELIVERY[r.delivery] ?? "Enviada")
                            : RECIPIENT_LABEL[r.status]}
                        </span>
                        {r.error && <div className="small mut">{r.error}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {pages > 1 && (
            <nav className="pager" aria-label="Páginas" style={{ padding: 12 }}>
              {page > 1 ? (
                <Link className="btn sm" href={`/campanhas/${c.id}?page=${page - 1}`}>
                  Anterior
                </Link>
              ) : (
                <span />
              )}
              <span className="mut">
                Página {page} de {pages}
              </span>
              {page < pages ? (
                <Link className="btn sm" href={`/campanhas/${c.id}?page=${page + 1}`}>
                  Próxima
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </section>

        <aside className="stack">
          <section className="card stack" style={{ gap: 10 }}>
            <h2>Mensagem</h2>
            <div className="wa-preview">{renderBody(c.body_preview, "Mariana Costa", c.uses_name)}</div>
            <p className="small mut">Prévia com o nome de exemplo &quot;Mariana&quot;.</p>
          </section>
          <section className="card stack" style={{ gap: 10 }}>
            <h2>Público</h2>
            <p className="small">
              {aud.statuses?.length ? aud.statuses.map((k) => STATUS_LABEL[k]).join(", ") : "Todas as situações"}
            </p>
            {tagNames.length > 0 && (
              <div className="row" style={{ gap: 4 }}>
                {tagNames.map((t) => (
                  <span key={t.id} className="tag" data-c={t.color}>
                    {t.name}
                  </span>
                ))}
              </div>
            )}
            <p className="small mut">Quem pediu para não receber fica sempre de fora.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
