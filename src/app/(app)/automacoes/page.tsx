import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { TZ } from "@/modules/agenda/schema";
import { saveReminder, toggleRule } from "@/modules/automacoes/actions";
import { automationReport, listRules, reminderSettings } from "@/modules/automacoes/queries";
import { MODELS, RULE_MAX, ruleWhen } from "@/modules/automacoes/schema";
import { listTags } from "@/modules/crm/queries";
import { whatsappChannel } from "@/modules/whatsapp/channel";
import { listLabels } from "@/modules/whatsapp/labels";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { Icon } from "@/shared/ui/icons";
import { FormField, NativeSelect, Textarea } from "@/shared/ui/input";
import { EmptyState, PageHeader, StatCard, StatGrid } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Automações" };

const RUN_STATUS: Record<string, string> = {
  queued: "na fila",
  sent: "enviada",
  delivered: "entregue",
  read: "lida",
  failed: "falhou",
};
const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function AutomationsPage() {
  const s = await requireOrgSession("automations:manage");
  const db = createAdminClient();
  const [rules, reminder, report, wa, tags, labels] = await Promise.all([
    listRules(db, s.org.id),
    reminderSettings(db, s.org.id),
    automationReport(db, s.org.id),
    whatsappChannel(db, s.org.id),
    listTags(s.org.id),
    listLabels(db, s.org.id),
  ]);
  const names = new Map([...tags, ...labels].map((t) => [t.id, t.name]));
  const active = rules.filter((r) => r.active).length + (reminder.reminder_enabled ? 1 : 0);
  const full = rules.length >= RULE_MAX;

  return (
    <div className="flex w-full max-w-4xl flex-col gap-5">
      <PageHeader title="Automações" description="Mensagens que saem sozinhas pelo WhatsApp da clínica, sem IA.">
        {!full && (
          <Link href="/automacoes/nova" className={buttonVariants()}>
            <Icon name="plus" /> Nova automação
          </Link>
        )}
      </PageHeader>
      {wa.channel !== "web" && (
        <Alert tone="err" role="status">
          O WhatsApp da clínica não está conectado, então nada é enviado. Conecte em{" "}
          <Link href="/configuracoes">Configurações</Link>.
        </Alert>
      )}
      <StatGrid>
        <StatCard label="Ligadas" value={active} icon="zap" />
        <StatCard label="Mensagens enviadas" value={report.messages} note="em 30 dias" icon="send" tone="in" />
        <StatCard label="Confirmaram pelo lembrete" value={report.confirmed} note={`de ${report.reminders}`} icon="check" tone="ok" />
      </StatGrid>

      <Card>
        <CardHeader title="Suas automações" />
        {rules.length === 0 ? (
          <EmptyState icon="zap" title="Nenhuma automação ainda">
            Comece por um modelo pronto, logo abaixo. Você revisa o texto antes de ligar.
          </EmptyState>
        ) : (
          <ul className="mt-3 divide-y border-t">
            {rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 sm:flex-nowrap">
                <div className="flex min-w-0 flex-1 basis-full flex-col gap-1 sm:basis-auto">
                  <span className="flex flex-wrap items-center gap-2">
                    <Link href={`/automacoes/${r.id}`} className="font-medium [overflow-wrap:anywhere] hover:text-primary">
                      {r.name}
                    </Link>
                    <Badge tone={r.active ? "ok" : ""}>{r.active ? "Ligada" : "Desligada"}</Badge>
                  </span>
                  <span className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
                    {ruleWhen(r, names.get(r.tag_id ?? r.label_id ?? "") ?? null)}
                  </span>
                  {r.message && <span className="line-clamp-2 text-[13px]">{r.message}</span>}
                </div>
                <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
                  {r.runs} {r.runs === 1 ? "vez" : "vezes"} em 30 dias
                </span>
                <form action={toggleRule}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="on" value={r.active ? "0" : "1"} />
                  <Button type="submit" size="sm" variant={r.active ? "outline" : "default"} aria-label={`${r.active ? "Desligar" : "Ligar"} ${r.name}`}>
                    {r.active ? "Desligar" : "Ligar"}
                  </Button>
                </form>
                <Link href={`/automacoes/${r.id}`} className={buttonVariants({ variant: "ghost", size: "sm" })} aria-label={`Editar ${r.name}`}>
                  Editar
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Lembrete da véspera"
          description="Vai no dia anterior para quem tem horário aguardando confirmação."
          action={<Badge tone={reminder.reminder_enabled ? "ok" : ""}>{reminder.reminder_enabled ? "Ligado" : "Desligado"}</Badge>}
        />
        <CardContent>
          <Form action={saveReminder} submit="Salvar lembrete" variant="secondary">
            <label className="flex items-center gap-2.5 font-medium">
              <input
                type="checkbox"
                name="reminder_enabled"
                defaultChecked={reminder.reminder_enabled}
                key={String(reminder.reminder_enabled)}
                className="size-4 accent-primary"
              />
              Lembrete ligado
            </label>
            <FormField label="Enviar a partir das" className="sm:max-w-40">
              <NativeSelect name="reminder_hour" defaultValue={String(reminder.reminder_hour)}>
                {Array.from({ length: 12 }, (_, i) => i + 8).map((h) => (
                  <option key={h} value={h}>
                    {h}h
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Mensagem" hint="pode usar {nome}, {clinica}, {dia} e {hora}">
              <Textarea name="reminder_text" rows={3} maxLength={1000} defaultValue={reminder.reminder_text} key={reminder.reminder_text} />
            </FormField>
            <p className="text-xs text-muted-foreground">
              O sistema acrescenta “Responda 1 para confirmar ou 2 para remarcar” e muda o horário na agenda conforme a resposta.
            </p>
          </Form>
        </CardContent>
      </Card>

      {!full && (
        <Card>
          <CardHeader title="Modelos prontos" description="Abrem preenchidos e desligados, para você revisar." />
          <CardContent>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(MODELS).map(([k, m]) => (
                <li key={k}>
                  <Link
                    href={`/automacoes/nova?modelo=${k}`}
                    className="flex h-full flex-col gap-1 rounded-lg border p-4 transition-colors hover:border-primary/50 hover:bg-accent"
                  >
                    <span className="font-medium">{m.rule.name}</span>
                    <span className="text-[13px] text-muted-foreground">{m.about}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {report.recent.length > 0 && (
        <Card>
          <CardHeader title="Últimas ações" />
          <ul className="mt-3 divide-y border-t">
            {report.recent.map((x) => (
              <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-[13px]">
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <Link href={`/contatos/${x.contacts.id}`} className="font-medium hover:text-primary">
                    {x.contacts.name}
                  </Link>{" "}
                  · {x.automation_rules.name}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {x.messages ? `Mensagem ${RUN_STATUS[x.messages.status] ?? x.messages.status}` : "Sem mensagem"} · {when(x.created_at)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-xs text-muted-foreground">
        Para proteger o número, o que a clínica inicia sai com um intervalo de cerca de 1 minuto, das 8h às 20h, até 100 mensagens em 24
        horas. O WhatsApp pode bloquear números que mandam muitas mensagens a quem não espera.
      </p>
    </div>
  );
}
