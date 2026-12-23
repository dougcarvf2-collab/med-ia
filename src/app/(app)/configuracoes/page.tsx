import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { renameOrganization } from "@/core/organizations/actions";
import { can } from "@/core/permissions";
import { siteUrl } from "@/core/site-url";
import {
  createPairCode,
  disconnectWhatsApp,
  disconnectWhatsAppWeb,
  saveWhatsAppAccount,
} from "@/modules/atendimento/actions";
import { whatsappAccount } from "@/modules/atendimento/queries";
import { formatPhone } from "@/modules/crm/schema";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { whatsappChannel } from "@/modules/whatsapp/channel";
import { webOnline } from "@/modules/whatsapp/web";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { CodeBox } from "@/shared/ui/copy-link";
import { Field, Form } from "@/shared/ui/form";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const s = await requireOrgSession("settings:edit");
  const manageWa = can(s.role, "whatsapp:manage");
  const [wa, base, { web }] = await Promise.all([
    whatsappAccount(s.org.id),
    siteUrl(),
    whatsappChannel(createAdminClient(), s.org.id),
  ]);
  const paired = Boolean(web?.paired_at);
  const online = webOnline(web);
  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <PageHeader title="Configurações" description="Dados da clínica e conexão do WhatsApp." />
      <Card>
        <CardHeader
          title="Clínica"
          description={`Plano ${s.org.plan === "start" ? "Start" : "Professional"}. Para mudar de plano, fale com a equipe MED.IA.`}
        />
        <CardContent>
          <Form action={renameOrganization} submit="Salvar">
            <Field label="Nome da clínica" name="name" defaultValue={s.org.name} />
          </Form>
        </CardContent>
      </Card>
      {manageWa && (
        <Card id="whatsapp" className="scroll-mt-20">
          <CardHeader
            title="WhatsApp Web"
            action={
              online ? (
                <Badge tone="ok">Conectado{web?.phone ? ` · ${formatPhone(web.phone)}` : ""}</Badge>
              ) : (
                <Badge tone="wa">{paired ? "Fora do ar" : "Não conectado"}</Badge>
              )
            }
          />
          <CardContent>
            {paired && !online && (
              <Alert tone="err" role="status">
                {web?.state === "numero_diferente"
                  ? "O número aberto no WhatsApp Web não é o que foi conectado. Abra o número certo ou gere um código novo para trocar."
                  : web?.state === "numero_em_uso"
                    ? "Esse número já está conectado a outra clínica."
                    : "Abra o WhatsApp Web no computador com a extensão para voltar a receber e enviar."}
              </Alert>
            )}
            <p className="text-muted-foreground">
              Use o número da clínica como já usa hoje, sem conta na Meta. Uma extensão do Chrome liga o WhatsApp Web ao
              MED.IA e precisa ficar aberta em um computador. Basta um computador por clínica.
            </p>
            <ol className="flex list-decimal flex-col gap-2.5 rounded-lg bg-muted/60 py-4 pr-4 pl-9 marker:font-semibold marker:text-primary">
              <li className="pl-1">
                <a
                  href="/extensao/media-whatsapp.zip"
                  download
                  className="font-medium text-primary underline underline-offset-2"
                >
                  Baixe a extensão
                </a>{" "}
                e descompacte em uma pasta que não será apagada.
              </li>
              <li className="pl-1">
                No Chrome, abra <code className="font-mono text-[13px]">chrome://extensions</code>, ligue o &quot;Modo
                do desenvolvedor&quot;, clique em &quot;Carregar sem compactação&quot; e escolha a pasta.
              </li>
              <li className="pl-1">Abra o WhatsApp Web e entre com o número da clínica (QR code no celular).</li>
              <li className="pl-1">Gere o código abaixo, clique no ícone do MED.IA no Chrome e digite o código.</li>
            </ol>
            <Form
              action={createPairCode}
              submit={paired ? "Gerar código para reconectar" : "Gerar código"}
              variant={paired ? "secondary" : "primary"}
            >
              {null}
            </Form>
            <p className="text-xs text-muted-foreground">
              Este caminho não é oficial: o WhatsApp pode bloquear números que automatizam o uso, principalmente com
              envio em massa. Todas as conversas individuais desse número passam a aparecer no MED.IA.
            </p>
            {paired && (
              <form action={disconnectWhatsAppWeb}>
                <Button variant="destructive" size="sm" type="submit">
                  Desconectar
                </Button>
              </form>
            )}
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
    </div>
  );
}
