import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { renameOrganization } from "@/core/organizations/actions";
import { Field, Form } from "@/shared/ui/form";
import { can } from "@/core/permissions";
import { siteUrl } from "@/core/site-url";
import { disconnectWhatsApp, saveWhatsAppAccount } from "@/modules/atendimento/actions";
import { whatsappAccount } from "@/modules/atendimento/queries";
import { formatPhone } from "@/modules/crm/schema";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const s = await requireOrgSession("settings:edit");
  const manageWa = can(s.role, "whatsapp:manage");
  const [wa, base] = await Promise.all([whatsappAccount(s.org.id), siteUrl()]);
  return (
    <>
      <div>
        <h1>Configurações</h1>
        <p className="mut" style={{ marginTop: 4 }}>
          Dados da clínica e conexão do WhatsApp oficial.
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
            <Field label="Phone number ID" name="phoneNumberId" defaultValue={wa?.phone_number_id} autoComplete="off" />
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
        </section>
      )}
    </>
  );
}
