import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { listTags } from "@/modules/crm/queries";
import { CONTACT_STATUS, STATUS_LABEL } from "@/modules/crm/schema";
import { createCampaign } from "@/modules/campanhas/actions";
import { today } from "@/modules/agenda/schema";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { whatsappChannel } from "@/modules/whatsapp/channel";
import { Form } from "@/shared/ui/form";
import { Icon } from "@/shared/ui/icons";

export const metadata: Metadata = { title: "Nova campanha" };

export default async function NewCampaignPage() {
  const s = await requireOrgSession("campaigns:manage");
  const [tags, wa] = await Promise.all([listTags(s.org.id), whatsappChannel(createAdminClient(), s.org.id)]);
  const web = wa.channel === "web";

  return (
    <>
      <div className="head">
        <div>
          <Link href="/campanhas" className="btn ghost sm" style={{ marginLeft: -12 }}>
            <Icon name="left" size={16} /> Campanhas
          </Link>
          <h1 style={{ marginTop: 8 }}>Nova campanha</h1>
        </div>
      </div>

      <div className="detail">
        <section className="card">
          <Form action={createCampaign} submit="Salvar campanha">
            <label className="field">
              Nome da campanha
              <input name="name" placeholder="Ex.: Lembrete de retorno de dezembro" maxLength={120} />
            </label>

            <fieldset className="fs">
              <legend>{web ? "Mensagem" : "Mensagem (modelo da Meta)"}</legend>
              {!web && (
                <div className="grid2">
                  <label className="field">
                    Nome do modelo
                    <input name="templateName" placeholder="lembrete_retorno" className="mono" autoComplete="off" />
                  </label>
                  <label className="field">
                    Idioma
                    <select name="templateLang" defaultValue="pt_BR">
                      <option value="pt_BR">Português (Brasil)</option>
                      <option value="en_US">Inglês (EUA)</option>
                      <option value="es">Espanhol</option>
                    </select>
                  </label>
                </div>
              )}
              <label className="field">
                {web ? "Texto da mensagem" : "Texto do modelo (igual ao aprovado na Meta)"}
                <textarea
                  name="bodyPreview"
                  rows={4}
                  maxLength={1024}
                  defaultValue="Olá, {{1}}! Aqui é da clínica. Está na hora de agendar o seu retorno. Responda esta mensagem para escolher um horário. Para não receber mais avisos, responda SAIR."
                />
              </label>
              <label className="check">
                <input type="checkbox" name="usesName" defaultChecked /> Usar o primeiro nome do contato no {"{{1}}"}
              </label>
            </fieldset>

            <fieldset className="fs">
              <legend>Quem recebe</legend>
              <p className="small mut">
                Sem nada marcado, vai para todos os contatos. Quem pediu para não receber fica de fora sempre.
              </p>
              <div className="checks">
                {CONTACT_STATUS.map((k) => (
                  <label key={k} className="chip-check">
                    <input type="checkbox" name="statuses" value={k} /> {STATUS_LABEL[k]}
                  </label>
                ))}
              </div>
              {tags.length > 0 && (
                <>
                  <p className="small mut">E que tenham alguma destas etiquetas:</p>
                  <div className="checks">
                    {tags.map((t) => (
                      <label key={t.id} className="chip-check">
                        <input type="checkbox" name="tagIds" value={t.id} />
                        <span className="dot" data-c={t.color} aria-hidden="true" /> {t.name}
                      </label>
                    ))}
                  </div>
                </>
              )}
            </fieldset>

            <fieldset className="fs">
              <legend>Agendar (opcional)</legend>
              <div className="grid2">
                <label className="field">
                  Data
                  <input name="scheduleDay" type="date" min={today()} />
                </label>
                <label className="field">
                  Hora
                  <input name="scheduleTime" type="time" step={300} />
                </label>
              </div>
              <p className="small mut">Sem data, a campanha fica como rascunho e você dispara quando quiser.</p>
            </fieldset>
          </Form>
        </section>

        <aside className="stack">
          <section className="card stack" style={{ gap: 10 }}>
            <h2>Antes de disparar</h2>
            <ul className="lp-list small">
              <li>
                <Icon name="check" size={16} />{" "}
                {web
                  ? "Pelo WhatsApp Web sai uma mensagem a cada 30 segundos, até 200 por dia, com o navegador aberto. O WhatsApp proíbe envio em massa por esse caminho e pode bloquear o número: use listas pequenas."
                  : "Crie e aprove o modelo no WhatsApp Manager da Meta. Fora da janela de 24h, o WhatsApp só aceita modelos aprovados."}
              </li>
              <li>
                <Icon name="check" size={16} /> Envie só para quem autorizou receber mensagens da clínica (LGPD e regras
                da Meta).
              </li>
              <li>
                <Icon name="check" size={16} /> Assuntos administrativos: retorno, confirmação, avisos. Nunca orientação
                clínica.
              </li>
              <li>
                <Icon name="check" size={16} /> Quem responder SAIR ou PARAR deixa de receber campanhas automaticamente.
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
