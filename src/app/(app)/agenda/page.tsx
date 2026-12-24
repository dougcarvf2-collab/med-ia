import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { can } from "@/core/permissions";
import { listAppointments, type Appointment } from "@/modules/agenda/queries";
import { setAppointmentStatus } from "@/modules/agenda/actions";
import {
  APPT_KIND_LABEL,
  APPT_STATUS,
  APPT_STATUS_LABEL,
  APPT_STATUS_TONE,
  addDays,
  dayLabel,
  dayOf,
  isDay,
  timeOf,
  today,
  weekStart,
} from "@/modules/agenda/schema";
import { teamMembers } from "@/modules/atendimento/queries";
import { Avatar } from "@/shared/ui/avatar";
import { Badge, TONE_FILL, TONE_SOFT, type Tone } from "@/shared/ui/badge";
import { buttonVariants } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { cn } from "@/shared/ui/cn";
import { AutoSubmitSelect, FilterSelect } from "@/shared/ui/auto-submit";
import { Icon } from "@/shared/ui/icons";
import { EmptyState, PageHeader, Segmented, StatCard, StatGrid } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Agenda" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const STATUS_OPTIONS = APPT_STATUS.map((k) => [k, APPT_STATUS_LABEL[k]] as const);

function hrefFor(day: string, view: "dia" | "semana", prof: string) {
  return `/agenda?dia=${day}${view === "semana" ? "&ver=semana" : ""}${prof ? `&prof=${prof}` : ""}`;
}

export default async function AgendaPage({ searchParams }: { searchParams: SP }) {
  const s = await requireOrgSession("agenda:view");
  const edit = can(s.role, "agenda:edit");
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? raw[k][0] : raw[k]);
  const view = one("ver") === "semana" ? "semana" : "dia";
  const now = today();
  const day = isDay(one("dia")) ? (one("dia") as string) : now;
  const from = view === "semana" ? weekStart(day) : day;
  const days = view === "semana" ? 7 : 1;
  // O médico só vê os próprios horários: não há o que filtrar.
  const team = edit ? await teamMembers(s.org.id) : [];
  const prof = team.find((m) => m.id === one("prof"))?.id ?? "";
  const href = (d: string, v: "dia" | "semana") => hrefFor(d, v, prof);
  const items = await listAppointments(s.org.id, from, days, prof || undefined);
  const newHref = `/agenda/novo?dia=${day}${prof ? `&prof=${prof}` : ""}`;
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

  const arrow = buttonVariants({ variant: "outline", size: "icon" });

  return (
    <>
      <PageHeader
        title="Agenda"
        description={`${title.charAt(0).toUpperCase() + title.slice(1)}${day === now && view === "dia" ? " · hoje" : ""}`}
      >
        <Link className={arrow} href={href(addDays(day, -step), view)} aria-label="Anterior">
          <Icon name="left" />
        </Link>
        <Link className={buttonVariants({ variant: "outline" })} href={href(now, view)}>
          Hoje
        </Link>
        <Link className={arrow} href={href(addDays(day, step), view)} aria-label="Próximo">
          <Icon name="right" />
        </Link>
        <Segmented
          label="Visualização"
          items={[
            { href: href(day, "dia"), label: "Dia", active: view === "dia" },
            { href: href(day, "semana"), label: "Semana", active: view === "semana" },
          ]}
        />
        {edit && (
          <Link href={newHref} className={buttonVariants()}>
            <Icon name="plus" /> Novo horário
          </Link>
        )}
      </PageHeader>

      {edit && (
        <div className="flex flex-wrap items-center gap-3">
          <form action="/agenda" className="w-full sm:w-64">
            <input type="hidden" name="dia" value={day} />
            {view === "semana" && <input type="hidden" name="ver" value="semana" />}
            <FilterSelect name="prof" defaultValue={prof} aria-label="Filtrar por profissional">
              <option value="">Todos os profissionais</option>
              {team.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </FilterSelect>
          </form>
          {can(s.role, "team:manage") && (
            <Link
              href={`/agenda/horarios${prof ? `?prof=${prof}` : ""}`}
              className={buttonVariants({ variant: "outline" })}
            >
              <Icon name="clock" /> Horários de atendimento
            </Link>
          )}
        </div>
      )}

      <StatGrid>
        <StatCard label="Horários" value={counts.total} icon="cal" />
        <StatCard label="Confirmados" value={counts.confirmado} icon="check" tone="ok" />
        <StatCard label="Aguardando confirmação" value={counts.agendado} icon="alert" tone="wa" />
        <StatCard label="Faltas" value={counts.faltou} icon="absent" tone="er" />
      </StatGrid>

      {view === "dia" ? (
        <Card className="overflow-hidden">
          {items.length === 0 ? (
            <EmptyState
              icon="cal"
              title="Nenhum horário neste dia"
              action={
                edit && (
                  <Link href={newHref} className={buttonVariants()}>
                    <Icon name="plus" /> Novo horário
                  </Link>
                )
              }
            >
              {edit ? "Marque um horário para um contato da clínica." : "Os horários marcados com você aparecem aqui."}
            </EmptyState>
          ) : (
            <ul className="divide-y">
              {items.map((a) => (
                <ApptRow key={a.id} a={a} edit={edit} />
              ))}
            </ul>
          )}
        </Card>
      ) : (
        <div className="grid gap-px overflow-hidden rounded-xl border bg-border shadow-xs sm:grid-cols-2 lg:grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => {
            const list = items.filter((a) => dayOf(a.starts_at) === d);
            const isToday = d === now;
            return (
              <section key={d} className="flex min-w-0 flex-col gap-2 bg-card p-2.5 lg:min-h-96">
                <Link
                  href={href(d, "dia")}
                  className="flex items-center justify-between rounded-lg px-1.5 py-1 text-[13px] font-medium text-muted-foreground hover:bg-accent"
                >
                  <span className="capitalize">{dayLabel(d, { weekday: "short" }).replace(".", "")}</span>
                  <span
                    className={cn(
                      "grid size-8 place-items-center rounded-full text-base font-semibold text-foreground tabular-nums",
                      isToday && "bg-primary text-primary-foreground",
                    )}
                  >
                    {dayLabel(d, { day: "2-digit" })}
                  </span>
                </Link>
                {list.length === 0 ? (
                  <p className="px-1.5 text-xs text-muted-foreground">Livre</p>
                ) : (
                  list.map((a) => (
                    <Link
                      key={a.id}
                      href={edit ? `/agenda/${a.id}` : `/contatos/${a.contact.id}`}
                      title={APPT_STATUS_LABEL[a.status]}
                      className={cn(
                        "flex min-w-0 flex-col rounded-lg px-2.5 py-1.5 text-[13px] leading-4.5 transition-shadow hover:shadow-md",
                        TONE_SOFT[APPT_STATUS_TONE[a.status] as Tone],
                        a.status === "cancelado" && "line-through opacity-70",
                      )}
                    >
                      <span className="text-xs font-semibold tabular-nums">{timeOf(a.starts_at)}</span>
                      <span className="truncate font-medium text-foreground">{a.contact.name}</span>
                      <span className="truncate text-xs">{APPT_KIND_LABEL[a.kind]}</span>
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

function ApptRow({ a, edit }: { a: Appointment; edit: boolean }) {
  const tone = APPT_STATUS_TONE[a.status] as Tone;
  const canceled = a.status === "cancelado";
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 sm:flex-nowrap sm:px-5">
      <div className="flex w-14 shrink-0 flex-col tabular-nums">
        <span className="text-base font-semibold">{timeOf(a.starts_at)}</span>
        <span className="text-xs text-muted-foreground">{a.duration_min} min</span>
      </div>
      <span className={cn("h-10 w-1 shrink-0 rounded-full", TONE_FILL[tone])} aria-hidden="true" />
      <Avatar name={a.contact.name} className="max-sm:hidden" />
      <div className="flex min-w-0 flex-1 flex-col">
        <Link
          href={`/contatos/${a.contact.id}`}
          className={cn("truncate font-medium hover:text-primary", canceled && "text-muted-foreground line-through")}
        >
          {a.contact.name}
        </Link>
        <span className="text-[13px] text-muted-foreground">
          {APPT_KIND_LABEL[a.kind]}
          {a.professional ? ` · ${a.professional}` : ""}
          {a.notes ? ` · ${a.notes}` : ""}
          {a.reminded && a.status === "agendado" && !a.wantsChange ? " · Lembrete enviado" : ""}
        </span>
      </div>
      {a.wantsChange && <Badge tone="er">Pediu para remarcar</Badge>}
      {edit ? (
        <AutoSubmitSelect
          action={setAppointmentStatus}
          hidden={{ id: a.id }}
          name="status"
          value={a.status}
          options={STATUS_OPTIONS}
          label={`Situação do horário de ${a.contact.name}`}
          className="w-full shrink-0 sm:w-56"
          selectClassName={cn("h-9 border-transparent font-medium shadow-none", TONE_SOFT[tone])}
        />
      ) : (
        <Badge tone={tone}>{APPT_STATUS_LABEL[a.status]}</Badge>
      )}
      {edit && (
        <Link
          href={`/agenda/${a.id}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-label={`Editar ou remarcar o horário de ${a.contact.name}`}
        >
          Editar
        </Link>
      )}
    </li>
  );
}
