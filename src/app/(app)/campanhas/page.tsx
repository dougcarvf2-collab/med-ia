import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { listCampaigns } from "@/modules/campanhas/queries";
import { CAMPAIGN_STATUS_LABEL, CAMPAIGN_STATUS_TONE } from "@/modules/campanhas/schema";
import { Badge } from "@/shared/ui/badge";
import { buttonVariants } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Icon } from "@/shared/ui/icons";
import { EmptyState, PageHeader, StatCard, StatGrid } from "@/shared/ui/page-parts";
import { Progress } from "@/shared/ui/progress";
import { Table, Td, Th, Tr } from "@/shared/ui/table";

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
      <PageHeader title="Campanhas" description="Uma mensagem para um grupo de contatos da clínica.">
        <Link href="/campanhas/nova" className={buttonVariants()}>
          <Icon name="plus" /> Nova campanha
        </Link>
      </PageHeader>

      <StatGrid>
        <StatCard label="Campanhas" value={list.length} icon="send" />
        <StatCard label="Agendadas" value={scheduled} icon="cal" tone="in" />
        <StatCard label="Mensagens enviadas" value={sentTotal} icon="check" tone="ok" />
      </StatGrid>

      <Card className="overflow-hidden">
        {list.length === 0 ? (
          <EmptyState
            icon="send"
            title="Nenhuma campanha ainda"
            action={
              <Link href="/campanhas/nova" className={buttonVariants()}>
                <Icon name="plus" /> Criar campanha
              </Link>
            }
          >
            Avise pacientes sobre retorno, confirme horários ou comunique mudanças da clínica para vários contatos de
            uma vez.
          </EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Campanha</Th>
                <Th>Situação</Th>
                <Th className="hidden md:table-cell">Quando</Th>
                <Th>Envio</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => {
                const done = c.sent + c.failed + c.skipped;
                const pct = c.total ? Math.round((done / c.total) * 100) : 0;
                return (
                  <Tr key={c.id} className="relative">
                    <Td>
                      <Link
                        href={`/campanhas/${c.id}`}
                        className="font-medium after:absolute after:inset-0 hover:text-primary"
                      >
                        {c.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">{c.template_name ?? "WhatsApp Web"}</div>
                    </Td>
                    <Td>
                      <Badge tone={CAMPAIGN_STATUS_TONE[c.status]}>{CAMPAIGN_STATUS_LABEL[c.status]}</Badge>
                    </Td>
                    <Td className="hidden whitespace-nowrap text-muted-foreground tabular-nums md:table-cell">
                      {c.status === "agendada" && c.scheduled_at
                        ? `Agendada para ${fmt(c.scheduled_at)}`
                        : c.finished_at
                          ? fmt(c.finished_at)
                          : c.started_at
                            ? `Desde ${fmt(c.started_at)}`
                            : `Criada ${fmt(c.created_at)}`}
                    </Td>
                    <Td className="min-w-40">
                      {c.total ? (
                        <div className="flex flex-col gap-1.5">
                          <Progress value={pct} />
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {c.sent} de {c.total} enviadas{c.failed ? ` · ${c.failed} falhas` : ""}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
