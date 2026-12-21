import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { listContacts } from "@/modules/crm/queries";
import { CONTACT_STATUS, PAGE_SIZE, STATUS_LABEL, formatPhone, listFilters } from "@/modules/crm/schema";
import { StatusBadge } from "@/modules/crm/ui/contact-fields";

export const metadata: Metadata = { title: "Contatos" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function ContactsPage({ searchParams }: { searchParams: SP }) {
  const s = await requireOrgSession("crm:view");
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? raw[k][0] : raw[k]);
  const f = listFilters.parse({ q: one("q") ?? "", status: one("status") || undefined, tag: one("tag") || undefined, page: one("page") ?? 1 });
  const { rows, total, tags } = await listContacts(s.org.id, f);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(f.q || f.status || f.tag);

  const href = (page: number) => {
    const p = new URLSearchParams();
    if (f.q) p.set("q", f.q);
    if (f.status) p.set("status", f.status);
    if (f.tag) p.set("tag", f.tag);
    if (page > 1) p.set("page", String(page));
    const qs = p.toString();
    return qs ? `/contatos?${qs}` : "/contatos";
  };

  return (
    <>
      <div className="head">
        <div>
          <h1>Contatos</h1>
          <p className="mut" style={{ margin: "4px 0 0" }}>
            {total} {total === 1 ? "contato" : "contatos"}
            {filtered ? " encontrados" : ""}
          </p>
        </div>
        <Link href="/contatos/novo" className="btn primary">
          Novo contato
        </Link>
      </div>

      <form className="card filters" role="search" style={{ padding: 16 }}>
        <label className="field">
          Buscar
          <input name="q" defaultValue={f.q} placeholder="Nome ou telefone" />
        </label>
        <label className="field">
          Situação
          <select name="status" defaultValue={f.status ?? ""}>
            <option value="">Todas</option>
            {CONTACT_STATUS.map((st) => (
              <option key={st} value={st}>
                {STATUS_LABEL[st]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Etiqueta
          <select name="tag" defaultValue={f.tag ?? ""}>
            <option value="">Todas</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <button className="btn" type="submit">
            Filtrar
          </button>
          {filtered && (
            <Link href="/contatos" className="btn sm" style={{ height: 40 }}>
              Limpar
            </Link>
          )}
        </div>
      </form>

      {rows.length === 0 ? (
        <section className="card empty stack" style={{ alignItems: "center" }}>
          <h2>{filtered ? "Nenhum contato encontrado" : "Nenhum contato ainda"}</h2>
          <p className="mut" style={{ margin: 0, maxWidth: 420 }}>
            {filtered
              ? "Tente outro nome, telefone ou tire os filtros."
              : "Cadastre o primeiro contato. Quando o WhatsApp estiver conectado, quem escrever para a clínica entra aqui sozinho."}
          </p>
          {!filtered && (
            <Link href="/contatos/novo" className="btn primary">
              Cadastrar contato
            </Link>
          )}
        </section>
      ) : (
        <div className="card scroll" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Telefone</th>
                <th>Situação</th>
                <th className="hide-sm">Etiquetas</th>
                <th className="hide-sm">Cadastro</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/contatos/${c.id}`} className="rowlink">
                      {c.name}
                    </Link>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>{formatPhone(c.phone)}</td>
                  <td>
                    <StatusBadge status={c.status} />
                  </td>
                  <td className="hide-sm">
                    <div className="row" style={{ gap: 4 }}>
                      {c.tags.map((t) => (
                        <span key={t.id} className="tag" data-c={t.color}>
                          {t.name}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="hide-sm mut" style={{ whiteSpace: "nowrap" }}>
                    {new Date(c.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav className="pager" aria-label="Páginas">
          {f.page > 1 ? (
            <Link className="btn sm" href={href(f.page - 1)}>
              Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="mut">
            Página {f.page} de {pages}
          </span>
          {f.page < pages ? (
            <Link className="btn sm" href={href(f.page + 1)}>
              Próxima
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
