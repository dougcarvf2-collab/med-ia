import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { can } from "@/core/permissions";
import { contactStats, recentContacts } from "@/modules/crm/queries";
import { inboxCounts } from "@/modules/atendimento/queries";
import { listAppointments } from "@/modules/agenda/queries";
import { APPT_KIND_LABEL, APPT_STATUS_LABEL, APPT_STATUS_TONE, timeOf, today } from "@/modules/agenda/schema";
import { CONTACT_STATUS, STATUS_LABEL, formatPhone } from "@/modules/crm/schema";
import { STATUS_TONE, StatusBadge } from "@/modules/crm/ui/contact-fields";
import { Avatar } from "@/shared/ui/avatar";
import { Badge, TONE_FILL, type Tone } from "@/shared/ui/badge";
import { buttonVariants } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { cn } from "@/shared/ui/cn";
import { Icon, type IconName } from "@/shared/ui/icons";
import { BrandBanner, EmptyState, StatCard, StatGrid } from "@/shared/ui/page-parts";
import { Progress } from "@/shared/ui/progress";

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
  const tiles: { label: string; value: number; href: string; icon: IconName; tone: Tone }[] = [
    // O médico vê só as conversas dele: não há fila de pendentes.
    ...(can(s.role, "inbox:assign")
      ? [
          {
            label: "Conversas pendentes",
            value: inbox.pendentes,
            href: "/atendimento?aba=pendentes",
            icon: "inbox" as const,
            tone: "wa" as const,
          },
        ]
      : []),
    { label: "Minhas conversas", value: inbox.minhas, href: "/atendimento?aba=minhas", icon: "chat", tone: "br" },
    { label: "Horários hoje", value: todayAppts.length, href: "/agenda", icon: "cal", tone: "in" },
    { label: "Contatos", value: st.total, href: "/contatos", icon: "users", tone: "br" },
    { label: "Novos em 7 dias", value: st.recent, href: "/contatos", icon: "plus", tone: "ok" },
  ];
  const share = (n: number) => (st.total ? (n / st.total) * 100 : 0);
  const row = "flex items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/60";

  return (
    <>
      <BrandBanner
        title={`${greeting()}, ${firstName(s.fullName)}`}
        description={`Resumo do atendimento da ${s.org.name}.`}
      >
        {can(s.role, "crm:edit") && (
          <Link href="/contatos/novo" className={cn(buttonVariants(), "bg-[#4fd1c9] text-[#0a2f33] hover:bg-[#7fe8e0]")}>
            <Icon name="plus" /> Novo contato
          </Link>
        )}
      </BrandBanner>

      <StatGrid>
        {tiles.map((t) => (
          <StatCard key={t.label} {...t} />
        ))}
      </StatGrid>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader
              title="Horários de hoje"
              action={
                <Link href="/agenda" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                  Abrir agenda
                </Link>
              }
            />
            {todayAppts.length === 0 ? (
              <EmptyState icon="cal" title="Nenhum horário marcado para hoje" className="py-10" />
            ) : (
              <div className="flex flex-col py-3">
                {todayAppts.map((a) => (
                  <Link key={a.id} href={`/contatos/${a.contact.id}`} className={row}>
                    <span className="w-11 shrink-0 font-semibold tabular-nums">{timeOf(a.starts_at)}</span>
                    <span
                      className={cn("h-9 w-1 shrink-0 rounded-full", TONE_FILL[APPT_STATUS_TONE[a.status] as Tone])}
                      aria-hidden="true"
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium">{a.contact.name}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {APPT_KIND_LABEL[a.kind]}
                        <span className="sm:hidden"> · {APPT_STATUS_LABEL[a.status]}</span>
                      </span>
                    </span>
                    <Badge tone={APPT_STATUS_TONE[a.status]} className="max-sm:hidden">
                      {APPT_STATUS_LABEL[a.status]}
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </Card>
          <Card>
            <CardHeader
              title="Últimos contatos"
              action={
                <Link href="/contatos" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                  Ver todos
                </Link>
              }
            />
            {recent.length === 0 ? (
              <EmptyState icon="users" title="Nenhum contato ainda" className="py-10">
                Cadastre o primeiro para começar.
              </EmptyState>
            ) : (
              <div className="flex flex-col py-3">
                {recent.map((c) => (
                  <Link key={c.id} href={`/contatos/${c.id}`} className={row}>
                    <Avatar name={c.name} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium">{c.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{formatPhone(c.phone)}</span>
                    </span>
                    <StatusBadge status={c.status} />
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>

        <Card>
          <CardHeader title="Contatos por situação" />
          <div className="flex flex-col p-3 pt-2">
            {CONTACT_STATUS.map((k) => (
              <Link
                key={k}
                href={`/contatos?status=${k}`}
                className="flex flex-col gap-1.5 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60"
              >
                <span className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span>{STATUS_LABEL[k]}</span>
                  <span className="font-semibold tabular-nums">{st[k]}</span>
                </span>
                <Progress value={share(st[k])} barClassName={TONE_FILL[STATUS_TONE[k]]} />
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
