import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { contactStats, recentContacts } from "@/modules/crm/queries";
import { inboxCounts } from "@/modules/atendimento/queries";
import { listAppointments } from "@/modules/agenda/queries";
import { APPT_KIND_LABEL, APPT_STATUS_LABEL, APPT_STATUS_TONE, timeOf, today } from "@/modules/agenda/schema";
import { CONTACT_STATUS, STATUS_LABEL, formatPhone } from "@/modules/crm/schema";
import { StatusBadge } from "@/modules/crm/ui/contact-fields";
import { Icon, type IconName } from "@/shared/ui/icons";
import { initials } from "@/shared/ui/shell";

export const metadata: Metadata = { title: "Visão geral" };

function greeting() {
  const h = Number(
    new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }),
  );
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

/** Primeiro nome, pulando títulos como "Dra." ou "Dr.". */
function firstName(full: string) {
  const parts = full.trim().split(/\s+/);
  return parts.find((p) => !p.endsWith(".")) ?? parts[0] ?? "";
}

export default async function DashboardPage() {
  const s = await requireOrgSession("dashboard:view");
  const [st, recent, inbox, appts] = await Promise.all([
    contactStats(s.org.id),
    recentContacts(s.org.id),
    inboxCounts(s.org.id, s.userId),
    listAppointments(s.org.id, today(), 1),
  ]);
  const todayAppts = appts.filter((a) => a.status !== "cancelado");
  const tiles: { label: string; value: number; href: string; icon: IconName }[] = [
    { label: "Conversas pendentes", value: inbox.pendentes, href: "/atendimento?aba=pendentes", icon: "inbox" },
    { label: "Minhas conversas", value: inbox.minhas, href: "/atendimento?aba=minhas", icon: "chat" },
    { label: "Horários hoje", value: todayAppts.length, href: "/agenda", icon: "cal" },
    { label: "Contatos", value: st.total, href: "/contatos", icon: "users" },
    { label: "Novos em 7 dias", value: st.recent, href: "/contatos", icon: "plus" },
  ];
  const max = Math.max(1, ...CONTACT_STATUS.map((k) => st[k]));

  return (
    <>
      <div className="head">
        <div>
          <h1>
            {greeting()}, {firstName(s.fullName)}
          </h1>
          <p className="mut">Resumo dos contatos da {s.org.name}.</p>
        </div>
        <Link href="/contatos/novo" className="btn primary">
          <Icon name="plus" /> Novo contato
        </Link>
      </div>

      <div className="kpis">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="kpi">
            <span className="k-top">
              {t.label}
              <span className="k-ico">
                <Icon name={t.icon} size={16} />
              </span>
            </span>
            <b>{t.value}</b>
          </Link>
        ))}
      </div>

      <div className="g2">
        <section className="card flush">
          <div className="card-h">
            <h2>Últimos contatos</h2>
            <Link href="/contatos" className="btn ghost sm">
              Ver todos
            </Link>
          </div>
          {recent.length === 0 ? (
            <div className="empty">
              <span className="ico">
                <Icon name="users" size={26} />
              </span>
              <h2>Nenhum contato ainda</h2>
              <p className="mut">Cadastre o primeiro para começar.</p>
            </div>
          ) : (
            <div>
              {recent.map((c) => (
                <Link key={c.id} href={`/contatos/${c.id}`} className="li">
                  <span className="av">{initials(c.name)}</span>
                  <span className="grow" style={{ display: "flex", flexDirection: "column" }}>
                    <span className="ell" style={{ fontWeight: 600 }}>
                      {c.name}
                    </span>
                    <span className="mut small">{formatPhone(c.phone)}</span>
                  </span>
                  <StatusBadge status={c.status} />
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="card stack">
          <h2>Contatos por situação</h2>
          <div className="bars">
            {CONTACT_STATUS.map((k) => (
              <Link
                key={k}
                href={`/contatos?status=${k}`}
                className="r"
                style={{ color: "inherit", textDecoration: "none" }}
              >
                <span>{STATUS_LABEL[k]}</span>
                <span className="t">
                  <i style={{ width: `${(st[k] / max) * 100}%` }} />
                </span>
                <span className="mono" style={{ textAlign: "right" }}>
                  {st[k]}
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>

      <section className="card flush">
        <div className="card-h">
          <h2>Horários de hoje</h2>
          <Link href="/agenda" className="btn ghost sm">
            Abrir agenda
          </Link>
        </div>
        {todayAppts.length === 0 ? (
          <p className="mut" style={{ padding: 20 }}>
            Nenhum horário marcado para hoje.
          </p>
        ) : (
          <div>
            {todayAppts.map((a) => (
              <Link key={a.id} href={`/contatos/${a.contact.id}`} className="li">
                <span className="mono" style={{ width: 48, fontWeight: 500 }}>
                  {timeOf(a.starts_at)}
                </span>
                <span className="grow" style={{ display: "flex", flexDirection: "column" }}>
                  <span className="ell" style={{ fontWeight: 600 }}>
                    {a.contact.name}
                  </span>
                  <span className="mut small">{APPT_KIND_LABEL[a.kind]}</span>
                </span>
                <span className={`badge ${APPT_STATUS_TONE[a.status]}`}>{APPT_STATUS_LABEL[a.status]}</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
