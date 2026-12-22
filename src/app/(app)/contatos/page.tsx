import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { contactStats, listContacts } from "@/modules/crm/queries";
import {
  CONTACT_STATUS,
  PAGE_SIZE,
  STATUS_LABEL,
  formatPhone,
  listFilters,
  type ListFilters,
} from "@/modules/crm/schema";
import { StatusBadge } from "@/modules/crm/ui/contact-fields";
import { Icon } from "@/shared/ui/icons";
import { initials } from "@/shared/ui/shell";

export const metadata: Metadata = { title: "Contatos" };

type SP = Promise<Record<string, string | string[] | undefined>>;

function hrefFor(f: Partial<ListFilters>) {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.status) p.set("status", f.status);
  if (f.tag) p.set("tag", f.tag);
  if (f.page && f.page > 1) p.set("page", String(f.page));
  const qs = p.toString();
  return qs ? `/contatos?${qs}` : "/contatos";
}

export default async function ContactsPage({ searchParams }: { searchParams: SP }) {
  const s = await requireOrgSession("crm:view");
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? raw[k][0] : raw[k]);
  const f = listFilters.parse({
    q: one("q") ?? "",
    status: one("status") || undefined,
    tag: one("tag") || undefined,
    page: one("page") ?? 1,
  });
  const [{ rows, total, tags }, st] = await Promise.all([listContacts(s.org.id, f), contactStats(s.org.id)]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(f.q || f.status || f.tag);

  return (
    <>
      <div className="head">
        <div>
          <h1>Contatos</h1>
          <p className="mut">
            {total} {total === 1 ? "contato" : "contatos"}
            {filtered ? " encontrados" : " cadastrados"}
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <nav className="seg" aria-label="Visualização">
            <Link href="/contatos" aria-current="page">
              Lista
            </Link>
            <Link href="/contatos/quadro">Quadro</Link>
          </nav>
          <Link href="/contatos/novo" className="btn primary">
            <Icon name="plus" /> Novo contato
          </Link>
        </div>
      </div>

      <nav className="chips" aria-label="Filtrar por situação">
        <Link href={hrefFor({ q: f.q, tag: f.tag })} className="chip" aria-current={!f.status}>
          Todos <b>{st.total}</b>
        </Link>
        {CONTACT_STATUS.map((k) => (
          <Link
            key={k}
            href={hrefFor({ q: f.q, tag: f.tag, status: k })}
            className="chip"
            aria-current={f.status === k}
          >
            {STATUS_LABEL[k]} <b>{st[k]}</b>
          </Link>
        ))}
      </nav>

      <section className="card flush">
        <form className="toolbar" role="search">
          {f.status && <input type="hidden" name="status" value={f.status} />}
          <label className="field">
            <span className="hide-sm">Buscar</span>
            <span className="search">
              <Icon name="search" size={16} />
              <input
                name="q"
                defaultValue={f.q}
                placeholder="Nome ou telefone"
                aria-label="Buscar por nome ou telefone"
              />
            </span>
          </label>
          <label className="field">
            <span className="hide-sm">Etiqueta</span>
            <select name="tag" defaultValue={f.tag ?? ""} aria-label="Etiqueta">
              <option value="">Todas as etiquetas</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" type="submit">
              Filtrar
            </button>
            {filtered && (
              <Link href="/contatos" className="btn ghost">
                Limpar
              </Link>
            )}
          </div>
        </form>

        {rows.length === 0 ? (
          <div className="empty" style={{ borderTop: "1px solid var(--bd)" }}>
            <span className="ico">
              <Icon name={filtered ? "search" : "users"} size={26} />
            </span>
            <h2>{filtered ? "Nenhum contato encontrado" : "Nenhum contato ainda"}</h2>
            <p className="mut" style={{ maxWidth: 420 }}>
              {filtered
                ? "Tente outro nome ou telefone, ou limpe os filtros."
                : "Cadastre o primeiro contato. Quando o WhatsApp estiver conectado, quem escrever para a clínica entra aqui sozinho."}
            </p>
            {!filtered && (
              <Link href="/contatos/novo" className="btn primary" style={{ marginTop: 8 }}>
                <Icon name="plus" /> Cadastrar contato
              </Link>
            )}
          </div>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Nome</th>
                  <th className="hide-sm">Telefone</th>
                  <th>Situação</th>
                  <th className="hide-sm">Etiquetas</th>
                  <th className="hide-sm">Cadastro</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="link">
                    <td>
                      <div className="who-cell">
                        <span className="av sm">{initials(c.name)}</span>
                        <span style={{ display: "flex", flexDirection: "column" }}>
                          <Link href={`/contatos/${c.id}`} className="rowlink ell">
                            {c.name}
                          </Link>
                          <span className="mut small show-sm">{formatPhone(c.phone)}</span>
                        </span>
                      </div>
                    </td>
                    <td className="hide-sm mono" style={{ whiteSpace: "nowrap", fontSize: 13 }}>
                      {formatPhone(c.phone)}
                    </td>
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
      </section>

      {pages > 1 && (
        <nav className="pager" aria-label="Páginas">
          {f.page > 1 ? (
            <Link className="btn sm" href={hrefFor({ ...f, page: f.page - 1 })}>
              <Icon name="left" size={16} /> Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="mut">
            Página {f.page} de {pages}
          </span>
          {f.page < pages ? (
            <Link className="btn sm" href={hrefFor({ ...f, page: f.page + 1 })}>
              Próxima <Icon name="right" size={16} />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
