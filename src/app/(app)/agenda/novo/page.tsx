import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { contactOptions } from "@/modules/agenda/queries";
import { createAppointment } from "@/modules/agenda/actions";
import { APPT_KIND, APPT_KIND_LABEL, isDay, today } from "@/modules/agenda/schema";
import { teamMembers } from "@/modules/atendimento/queries";
import { formatPhone } from "@/modules/crm/schema";
import { Form } from "@/shared/ui/form";
import { Icon } from "@/shared/ui/icons";

export const metadata: Metadata = { title: "Novo horário" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function NewAppointmentPage({ searchParams }: { searchParams: SP }) {
  const s = await requireOrgSession("agenda:edit");
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? raw[k][0] : raw[k]);
  const day = isDay(one("dia")) ? (one("dia") as string) : today();
  const contactId = one("contato") ?? "";
  const [contacts, team] = await Promise.all([contactOptions(s.org.id), teamMembers(s.org.id)]);

  return (
    <>
      <div className="head">
        <div>
          <Link href={`/agenda?dia=${day}`} className="btn ghost sm" style={{ marginLeft: -12 }}>
            <Icon name="left" size={16} /> Agenda
          </Link>
          <h1 style={{ marginTop: 8 }}>Novo horário</h1>
        </div>
      </div>
      <section className="card" style={{ maxWidth: 640 }}>
        {contacts.length === 0 ? (
          <p className="mut">
            Cadastre um contato antes de marcar o horário. <Link href="/contatos/novo">Novo contato</Link>
          </p>
        ) : (
          <Form action={createAppointment} submit="Salvar horário">
            <label className="field">
              Contato
              <select name="contactId" defaultValue={contactId} required>
                <option value="">Escolha o contato</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {formatPhone(c.phone)}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid2">
              <label className="field">
                Data
                <input name="day" type="date" defaultValue={day} required />
              </label>
              <label className="field">
                Hora
                <input name="time" type="time" defaultValue="09:00" step={300} required />
              </label>
            </div>
            <div className="grid2">
              <label className="field">
                Tipo
                <select name="kind" defaultValue="consulta">
                  {APPT_KIND.map((k) => (
                    <option key={k} value={k}>
                      {APPT_KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Duração
                <select name="duration" defaultValue="30">
                  {[15, 20, 30, 40, 45, 60, 90].map((m) => (
                    <option key={m} value={m}>
                      {m} minutos
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              Profissional
              <select name="professionalId" defaultValue="">
                <option value="">Sem profissional definido</option>
                {team.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Observação administrativa (opcional)
              <input name="notes" maxLength={500} placeholder="Ex.: convênio, trazer pedido, sala 2" />
            </label>
            <p className="small mut">Não registre informação clínica aqui. A agenda não é prontuário.</p>
          </Form>
        )}
      </section>
    </>
  );
}
