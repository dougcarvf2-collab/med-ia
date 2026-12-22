import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { listAppointments, type Appointment } from "@/modules/agenda/queries";
import { setAppointmentStatus } from "@/modules/agenda/actions";
import {
  APPT_KIND_LABEL,
  APPT_STATUS,
  APPT_STATUS_LABEL,
  addDays,
  dayLabel,
  dayOf,
  isDay,
  timeOf,
  today,
  weekStart,
} from "@/modules/agenda/schema";
import { AutoSubmitSelect } from "@/shared/ui/auto-submit";
import { Icon } from "@/shared/ui/icons";
import { initials } from "@/shared/ui/shell";

export const metadata: Metadata = { title: "Agenda" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const STATUS_OPTIONS = APPT_STATUS.map((k) => [k, APPT_STATUS_LABEL[k]] as const);

function href(day: string, view: "dia" | "semana") {
  return `/agenda?dia=${day}${view === "semana" ? "&ver=semana" : ""}`;
}

export default async function AgendaPage({ searchParams }: { searchParams: SP }) {
  const s = await requireOrgSession("agenda:view");
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? raw[k][0] : raw[k]);
  const view = one("ver") === "semana" ? "semana" : "dia";
  const now = today();
  const day = isDay(one("dia")) ? (one("dia") as string) : now;
  const from = view === "semana" ? weekStart(day) : day;
  const days = view === "semana" ? 7 : 1;
  const items = await listAppointments(s.org.id, from, days);
  const step = view === "semana" ? 7 : 1;

  const active = items.filter((a) => a.status !== "cancelado");
  const counts = {
    total: active.length,
    confirmado: active.filter((a) => a.status === "confirmado").length,
    agendado: active.filter((a) => a.status === "agendado").length,
    faltou: active.filter((a) => a.status === "faltou").length,
  };
  const title =
    view === "semana"
      ? `${dayLabel(from, { day: "numeric", month: "short" })} a ${dayLabel(addDays(from, 6), { day: "numeric", month: "short" })}`
      : dayLabel(day, { weekday: "long", day: "numeric", month: "long" });

  return (
    <>
      <div className="head">
        <div>
          <h1>Agenda</h1>
          <p className="mut">
            {title.charAt(0).toUpperCase() + title.slice(1)}
            {day === now && view === "dia" ? " · hoje" : ""}
          </p>
        </div>
        <Link href={`/agenda/novo?dia=${day}`} className="btn primary">
          <Icon name="plus" /> Novo horário
        </Link>
      </div>

      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn icon" href={href(addDays(day, -step), view)} aria-label="Anterior">
            <Icon name="left" />
          </Link>
          <Link className="btn" href={href(now, view)}>
            Hoje
          </Link>
          <Link className="btn icon" href={href(addDays(day, step), view)} aria-label="Próximo">
            <Icon name="right" />
          </Link>
        </div>
        <nav className="chips" aria-label="Visualização">
          <Link href={href(day, "dia")} className="chip" aria-current={view === "dia"}>
            Dia
          </Link>
          <Link href={href(day, "semana")} className="chip" aria-current={view === "semana"}>
            Semana
          </Link>
        </nav>
      </div>

      <div className="kpis">
        <div className="kpi">
          <span className="k-top">Horários</span>
          <b>{counts.total}</b>
        </div>
        <div className="kpi">
          <span className="k-top">Confirmados</span>
          <b>{counts.confirmado}</b>
        </div>
        <div className="kpi">
          <span className="k-top">Aguardando confirmação</span>
          <b>{counts.agendado}</b>
        </div>
        <div className="kpi">
          <span className="k-top">Faltas</span>
          <b>{counts.faltou}</b>
        </div>
      </div>

      {view === "dia" ? (
        <section className="card flush">
          {items.length === 0 ? (
            <Empty day={day} />
          ) : (
            <ul className="appts">
              {items.map((a) => (
                <ApptRow key={a.id} a={a} />
              ))}
            </ul>
          )}
        </section>
      ) : (
        <div className="week">
          {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => {
            const list = items.filter((a) => dayOf(a.starts_at) === d);
            return (
              <section key={d} className={d === now ? "card week-day today" : "card week-day"}>
                <Link href={href(d, "dia")} className="week-h">
                  <span style={{ textTransform: "capitalize" }}>{dayLabel(d, { weekday: "short" })}</span>
                  <b className="mono">{dayLabel(d, { day: "2-digit" })}</b>
                </Link>
                {list.length === 0 ? (
                  <p className="small mut">Livre</p>
                ) : (
                  list.map((a) => (
                    <Link key={a.id} href={`/contatos/${a.contact.id}`} className="week-item" data-s={a.status}>
                      <span className="mono small">{timeOf(a.starts_at)}</span>
                      <span className="ell">{a.contact.name}</span>
                      <span className="small mut ell">{APPT_KIND_LABEL[a.kind]}</span>
                    </Link>
                  ))
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function ApptRow({ a }: { a: Appointment }) {
  return (
    <li className="appt" data-s={a.status}>
      <div className="appt-time mono">
        {timeOf(a.starts_at)}
        <span className="small mut">{a.duration_min} min</span>
      </div>
      <span className="av sm">{initials(a.contact.name)}</span>
      <div className="grow" style={{ minWidth: 0 }}>
        <Link href={`/contatos/${a.contact.id}`} className="appt-name ell">
          {a.contact.name}
        </Link>
        <span className="small mut">
          {APPT_KIND_LABEL[a.kind]}
          {a.professional ? ` · ${a.professional}` : ""}
          {a.notes ? ` · ${a.notes}` : ""}
        </span>
      </div>
      <AutoSubmitSelect
        action={setAppointmentStatus}
        hidden={{ id: a.id }}
        name="status"
        value={a.status}
        options={STATUS_OPTIONS}
        label={`Situação do horário de ${a.contact.name}`}
        className="appt-status"
      />
    </li>
  );
}

function Empty({ day }: { day: string }) {
  return (
    <div className="empty">
      <span className="ico">
        <Icon name="cal" size={26} />
      </span>
      <h2>Nenhum horário neste dia</h2>
      <p className="mut">Marque um horário para um contato da clínica.</p>
      <Link href={`/agenda/novo?dia=${day}`} className="btn primary" style={{ marginTop: 8 }}>
        <Icon name="plus" /> Novo horário
      </Link>
    </div>
  );
}
