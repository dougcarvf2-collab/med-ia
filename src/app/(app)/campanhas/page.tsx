import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { listCampaigns } from "@/modules/campanhas/queries";
import { CAMPAIGN_STATUS_LABEL, CAMPAIGN_STATUS_TONE } from "@/modules/campanhas/schema";
import { Icon } from "@/shared/ui/icons";

export const metadata: Metadata = { title: "Campanhas" };

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

export default async function CampaignsPage() {
  const s = await requireOrgSession("campaigns:manage");
  const list = await listCampaigns(s.org.id);
  const sentTotal = list.reduce((n, c) => n + c.sent, 0);
  const scheduled = list.filter((c) => c.status === "agendada").length;

  return (
    <>
      <div className="head">
        <div>
          <h1>Campanhas</h1>
          <p className="mut">Mensagens de modelo aprovadas pela Meta, enviadas para um grupo de contatos.</p>
        </div>
        <Link href="/campanhas/nova" className="btn primary">
          <Icon name="plus" /> Nova campanha
        </Link>
      </div>

      <div className="kpis">
        <div className="kpi">
          <span className="k-top">Campanhas</span>
          <b>{list.length}</b>
        </div>
        <div className="kpi">
          <span className="k-top">Agendadas</span>
          <b>{scheduled}</b>
        </div>
        <div className="kpi">
          <span className="k-top">Mensagens enviadas</span>
          <b>{sentTotal}</b>
        </div>
      </div>

      <section className="card flush">
        {list.length === 0 ? (
          <div className="empty">
            <span className="ico">
              <Icon name="send" size={26} />
            </span>
            <h2>Nenhuma campanha ainda</h2>
            <p className="mut" style={{ maxWidth: 460 }}>
              Avise pacientes sobre retorno, confirme horários ou comunique mudanças da clínica para vários contatos de
              uma vez.
            </p>
            <Link href="/campanhas/nova" className="btn primary" style={{ marginTop: 8 }}>
              <Icon name="plus" /> Criar campanha
            </Link>
          </div>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Campanha</th>
                  <th>Situação</th>
                  <th className="hide-sm">Quando</th>
                  <th>Envio</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => {
                  const done = c.sent + c.failed + c.skipped;
                  const pct = c.total ? Math.round((done / c.total) * 100) : 0;
                  return (
                    <tr key={c.id} className="link">
                      <td>
                        <Link href={`/campanhas/${c.id}`} className="rowlink">
                          {c.name}
                        </Link>
                        <div className="small mut mono">{c.template_name}</div>
                      </td>
                      <td>
                        <span className={`badge ${CAMPAIGN_STATUS_TONE[c.status]}`}>
                          {CAMPAIGN_STATUS_LABEL[c.status]}
                        </span>
                      </td>
                      <td className="hide-sm mut" style={{ whiteSpace: "nowrap" }}>
                        {c.status === "agendada" && c.scheduled_at
                          ? `Agendada para ${fmt(c.scheduled_at)}`
                          : c.finished_at
                            ? fmt(c.finished_at)
                            : c.started_at
                              ? `Desde ${fmt(c.started_at)}`
                              : `Criada ${fmt(c.created_at)}`}
                      </td>
                      <td style={{ minWidth: 150 }}>
                        {c.total ? (
                          <div className="stack" style={{ gap: 4 }}>
                            <span className="progress" aria-hidden="true">
                              <i style={{ width: `${pct}%` }} />
                            </span>
                            <span className="small mut">
                              {c.sent} de {c.total} enviadas{c.failed ? ` · ${c.failed} falhas` : ""}
                            </span>
                          </div>
                        ) : (
                          <span className="small mut">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
