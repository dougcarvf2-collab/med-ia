import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { renameOrganization } from "@/core/organizations/actions";
import { Field, Form } from "@/shared/ui/form";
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
    <>
      <div>
        <h1>Configurações</h1>
        <p className="mut" style={{ marginTop: 4 }}>
          Dados da clínica e conexão do WhatsApp.
        </p>
      </div>
      <section className="card stack" style={{ maxWidth: 560 }}>
        <h2>Clínica</h2>
        <p className="mut small">
          Plano {s.org.plan === "start" ? "Start" : "Professional"}. Para mudar de plano, fale com a equipe MED.IA.
        </p>
        <Form action={renameOrganization} submit="Salvar">
          <Field label="Nome da clínica" name="name" defaultValue={s.org.name} />
        </Form>
      </section>
      {manageWa && (
        <section className="card stack" style={{ maxWidth: 560 }} id="whatsapp">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2>WhatsApp Web</h2>
            {online ? (
              <span className="badge ok">Conectado{web?.phone ? ` · ${formatPhone(web.phone)}` : ""}</span>
            ) : (
              <span className="badge wa">{paired ? "Fora do ar" : "Não conectado"}</span>
            )}
          </div>
          {paired && !online && (
            <p className="msg err" role="status">
              {web?.state === "numero_diferente"
                ? "O número aberto no WhatsApp Web não é o que foi conectado. Abra o número certo ou gere um código novo para trocar."
                : web?.state === "numero_em_uso"
                  ? "Esse número já está conectado a outra clínica."
                  : "Abra o WhatsApp Web no computador com a extensão para voltar a receber e enviar."}
            </p>
          )}
          <p className="mut small">
            Use o número da clínica como já usa hoje, sem conta na Meta. Uma extensão do Chrome liga o WhatsApp Web ao
            MED.IA e precisa ficar aberta em um computador. Basta um computador por clínica.
          </p>
          <ol className="small stack" style={{ gap: 6, margin: 0, paddingLeft: 20 }}>
            <li>
              <a href="/extensao/media-whatsapp.zip" download>
                Baixe a extensão
              </a>{" "}
              e descompacte em uma pasta que não será apagada.
            </li>
            <li>
              No Chrome, abra <code className="mono">chrome://extensions</code>, ligue o &quot;Modo do
              desenvolvedor&quot;, clique em &quot;Carregar sem compactação&quot; e escolha a pasta.
            </li>
            <li>Abra o WhatsApp Web e entre com o número da clínica (QR code no celular).</li>
            <li>Gere o código abaixo, clique no ícone do MED.IA no Chrome e digite o código.</li>
          </ol>
          <Form
            action={createPairCode}
            submit={paired ? "Gerar código para reconectar" : "Gerar código"}
            variant={paired ? "secondary" : "primary"}
          >
            {null}
          </Form>
          <p className="mut small">
            Este caminho não é oficial: o WhatsApp pode bloquear números que automatizam o uso, principalmente com envio
            em massa. Todas as conversas individuais desse número passam a aparecer no MED.IA.
          </p>
          {paired && (
            <form action={disconnectWhatsAppWeb}>
              <button className="btn danger sm" type="submit">
                Desconectar
              </button>
            </form>
          )}
        </section>
      )}
      {manageWa && (
        <details className="card" style={{ maxWidth: 560 }} open={Boolean(wa) && !paired}>
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>API oficial da Meta (alternativa)</summary>
          <div className="stack" style={{ marginTop: 16 }}>
            {paired && <p className="mut small">Enquanto o WhatsApp Web estiver conectado, os envios saem por ele.</p>}
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2>WhatsApp oficial</h2>
              {wa ? (
                <span className="badge ok">Conectado · {formatPhone(wa.display_phone)}</span>
              ) : (
                <span className="badge wa">Não conectado</span>
              )}
            </div>
            <p className="mut small">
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
            <div className="stack" style={{ gap: 6 }}>
              <span className="field">URL do webhook (cole no painel da Meta)</span>
              <code
                className="mono small"
                style={{
                  background: "var(--soft)",
                  border: "1px solid var(--bd)",
                  borderRadius: 8,
                  padding: "8px 10px",
                  overflowWrap: "anywhere",
                }}
              >
                {base}/api/whatsapp/webhook
              </code>
              <span className="mut small">
                O token de verificação é o valor de WHATSAPP_VERIFY_TOKEN definido na Vercel. Assine o campo
                &quot;messages&quot;.
              </span>
            </div>
            {wa && (
              <form action={disconnectWhatsApp}>
                <button className="btn danger sm" type="submit">
                  Desconectar
                </button>
              </form>
            )}
          </div>
        </details>
      )}
    </>
  );
}
