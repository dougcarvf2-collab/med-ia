import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { platformEntries } from "@/core/organizations/queries";
import { renameOrganization } from "@/core/organizations/actions";
import { PLANS, can } from "@/core/permissions";
import { saveRetention } from "@/core/privacy/actions";
import { privacySettings } from "@/core/privacy/queries";
import { RETENTION_LABEL, RETENTION_MONTHS, WAIT_DAYS, shortDate } from "@/core/privacy/schema";
import { siteUrl } from "@/core/site-url";
import { assistantSettings } from "@/modules/ai-engine/queries";
import { disconnectWhatsApp, saveWhatsAppAccount } from "@/modules/atendimento/actions";
import { whatsappAccount } from "@/modules/atendimento/queries";
import { WhatsAppWebCard } from "@/modules/atendimento/ui/whatsapp-web-card";
import { formatPhone } from "@/modules/crm/schema";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { whatsappChannel } from "@/modules/whatsapp/channel";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { CodeBox } from "@/shared/ui/copy-link";
import { Field, Form } from "@/shared/ui/form";
import { FormField, NativeSelect } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const s = await requireOrgSession("settings:edit");
  const manageWa = can(s.role, "whatsapp:manage");
  const db = createAdminClient();
  const [wa, base, { web }, assistant, entries, privacy] = await Promise.all([
    whatsappAccount(s.org.id),
    siteUrl(),
    whatsappChannel(db, s.org.id),
    assistantSettings(db, s.org.id),
    platformEntries(s.org.id),
    privacySettings(s.org.id),
  ]);
  const paired = Boolean(web?.paired_at);
  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <PageHeader title="Configurações" description="Dados da clínica, conexão do WhatsApp e assistente virtual." />
      <Card>
        <CardHeader
          title="Clínica"
          description={`Plano ${PLANS[s.org.plan].label}. Para mudar de plano, fale com a equipe MED.IA.`}
        />
        <CardContent>
          <Form action={renameOrganization} submit="Salvar">
            <Field label="Nome da clínica" name="name" defaultValue={s.org.name} />
          </Form>
        </CardContent>
      </Card>
      {manageWa && <WhatsAppWebCard web={web} />}
      {can(s.role, "ai:manage") && PLANS[s.org.plan].ai && (
        <Card id="assistente" className="scroll-mt-20">
          <CardHeader
            title="Assistente virtual (IA)"
            action={<Badge tone={assistant.enabled ? "ok" : "wa"}>{assistant.enabled ? "Ligada" : "Desligada"}</Badge>}
          />
          <CardContent>
            <p className="text-muted-foreground">
              Ligar, escolher como ela responde, cadastrar perguntas e ver os resultados ficam em uma página própria.
            </p>
            <Link href="/assistente" className={buttonVariants({ variant: "outline", size: "sm", className: "self-start" })}>
              Abrir Assistente
            </Link>
          </CardContent>
        </Card>
      )}
      {manageWa && (
        <Card>
          <details open={Boolean(wa) && !paired}>
            <summary className="rounded-xl px-5 py-4 text-base font-semibold marker:text-muted-foreground">
              API oficial da Meta (alternativa)
            </summary>
            <CardContent className="border-t">
              {paired && (
                <p className="text-muted-foreground">
                  Enquanto o WhatsApp Web estiver conectado, os envios saem por ele.
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">WhatsApp oficial</h2>
                {wa ? (
                  <Badge tone="ok">Conectado · {formatPhone(wa.display_phone)}</Badge>
                ) : (
                  <Badge tone="wa">Não conectado</Badge>
                )}
              </div>
              <p className="text-muted-foreground">
                Dados do painel da Meta (WhatsApp › Configuração da API). O token fica guardado só no servidor e nunca
                aparece na tela de novo.
              </p>
              <Form action={saveWhatsAppAccount} submit={wa ? "Salvar alterações" : "Conectar WhatsApp"}>
                <Field
                  label="Número da clínica"
                  name="displayPhone"
                  type="tel"
                  defaultValue={wa ? formatPhone(wa.display_phone) : undefined}
                  placeholder="(11) 99999-0000"
                />
                <Field
                  label="Phone number ID"
                  name="phoneNumberId"
                  defaultValue={wa?.phone_number_id}
                  autoComplete="off"
                />
                <Field
                  label="WhatsApp Business Account ID (opcional)"
                  name="wabaId"
                  defaultValue={wa?.waba_id ?? undefined}
                  autoComplete="off"
                />
                <Field
                  label={wa ? "Token de acesso (deixe vazio para manter o atual)" : "Token de acesso permanente"}
                  name="token"
                  type="password"
                  autoComplete="off"
                />
              </Form>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium">URL do webhook (cole no painel da Meta)</span>
                <CodeBox>{base}/api/whatsapp/webhook</CodeBox>
                <span className="text-xs text-muted-foreground">
                  O token de verificação é o valor de WHATSAPP_VERIFY_TOKEN definido na Vercel. Assine o campo
                  &quot;messages&quot;.
                </span>
              </div>
              {wa && (
                <form action={disconnectWhatsApp}>
                  <Button variant="destructive" size="sm" type="submit">
                    Desconectar
                  </Button>
                </form>
              )}
            </CardContent>
          </details>
        </Card>
      )}
      <Card id="privacidade" className="scroll-mt-20">
        <CardHeader
          title="Privacidade dos pacientes"
          description="Por quanto tempo as conversas ficam guardadas no MED.IA. O que está no celular da clínica não muda."
        />
        <CardContent>
          <Form action={saveRetention} submit="Salvar prazo">
            <FormField label="Guardar mensagens por" hint="defina com o advogado da clínica">
              <NativeSelect name="months" defaultValue={privacy.months ?? ""}>
                <option value="">Sem prazo</option>
                {RETENTION_MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {RETENTION_LABEL[m]}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <p className="text-[13px] text-muted-foreground">
              Mensagens mais antigas que o prazo são apagadas de vez. A limpeza começa {WAIT_DAYS} dias depois de salvar.
              {privacy.months && privacy.setAt && (
                <> Neste prazo, vale a partir de {shortDate(new Date(Date.parse(privacy.setAt) + WAIT_DAYS * 86_400_000).toISOString())}.</>
              )}
            </p>
          </Form>
          {privacy.pending.length > 0 && (
            <div className="flex flex-col gap-1 border-t pt-4">
              <h3 className="font-semibold">Exclusões marcadas</h3>
              <ul className="flex flex-col divide-y">
                {privacy.pending.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                    <Link href={`/contatos/${p.id}`} className="min-w-0 truncate font-medium hover:text-primary">
                      {p.name}
                    </Link>
                    <span className="shrink-0 text-muted-foreground tabular-nums">{shortDate(p.delete_after)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Link href="/privacidade" className="w-fit text-[13px] font-medium text-primary hover:underline">
            Como o MED.IA trata os dados
          </Link>
        </CardContent>
      </Card>
      <Card>
        <CardHeader
          title="Acessos da equipe MED.IA"
          description="Quando alguém da administração do MED.IA abre esta clínica, a data e o motivo ficam aqui."
        />
        <CardContent>
          {entries.length === 0 ? (
            <p className="text-muted-foreground">Nenhum acesso até agora.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {entries.map((e) => (
                <li key={e.id} className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:gap-4">
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {new Date(e.created_at).toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo",
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{e.reason ?? "Motivo não registrado"}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
