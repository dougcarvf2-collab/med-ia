import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { ROLE_LABEL } from "@/core/permissions";
import { contactStats } from "@/modules/crm/queries";

export const metadata: Metadata = { title: "Visão geral" };

export default async function DashboardPage() {
  const s = await requireOrgSession("dashboard:view");
  const st = await contactStats(s.org.id);
  const tiles = [
    { label: "Contatos", value: st.total, href: "/contatos" },
    { label: "Novos (7 dias)", value: st.recent, href: "/contatos" },
    { label: "Aguardando (novos)", value: st.novo, href: "/contatos?status=novo" },
    { label: "Em atendimento", value: st.em_atendimento, href: "/contatos?status=em_atendimento" },
    { label: "Agendados", value: st.agendado, href: "/contatos?status=agendado" },
    { label: "Pacientes", value: st.paciente, href: "/contatos?status=paciente" },
  ];
  return (
    <>
      <div className="head">
        <div>
          <h1>Olá, {s.fullName.split(" ")[0]}</h1>
          <p className="mut" style={{ margin: "4px 0 0" }}>
            {s.org.name} · {ROLE_LABEL[s.role]} · Plano {s.org.plan === "start" ? "Start" : "Professional"}
          </p>
        </div>
        <Link href="/contatos/novo" className="btn primary">
          Novo contato
        </Link>
      </div>
      <div className="stats">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="card stat rowlink" style={{ textDecoration: "none" }}>
            <span className="mut" style={{ fontSize: 13 }}>
              {t.label}
            </span>
            <b>{t.value}</b>
          </Link>
        ))}
      </div>
      <section className="card stack">
        <h2>Próximas etapas</h2>
        <p className="mut" style={{ margin: 0 }}>
          Atendimento pelo WhatsApp, agenda e automações chegam nas próximas etapas. Os contatos que você cadastrar agora
          já estarão lá quando o WhatsApp for conectado.
        </p>
      </section>
    </>
  );
}
