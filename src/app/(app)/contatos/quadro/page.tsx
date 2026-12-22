import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { listBoard } from "@/modules/crm/queries";
import { BOARD_LIMIT, CONTACT_SOURCE, SOURCE_LABEL, boardFilters, type BoardFilters } from "@/modules/crm/schema";
import { Board } from "@/modules/crm/ui/board";
import { Icon } from "@/shared/ui/icons";

export const metadata: Metadata = { title: "Quadro de contatos" };

type SP = Promise<Record<string, string | string[] | undefined>>;

function hrefFor(f: Partial<BoardFilters>) {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.tag) p.set("tag", f.tag);
  if (f.source) p.set("origem", f.source);
  const qs = p.toString();
  return qs ? `/contatos/quadro?${qs}` : "/contatos/quadro";
}

export default async function BoardPage({ searchParams }: { searchParams: SP }) {
  const s = await requireOrgSession("crm:view");
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? raw[k][0] : raw[k]);
  const f = boardFilters.parse({ q: one("q") ?? "", tag: one("tag") || undefined, source: one("origem") || undefined });
  const { cards, tags, truncated } = await listBoard(s.org.id, f);
  const filtered = Boolean(f.q || f.tag || f.source);

  return (
    <>
      <div className="head">
        <div>
          <h1>Contatos</h1>
          <p className="mut">
            {cards.length} {cards.length === 1 ? "contato" : "contatos"} no quadro
            {truncated ? ` (os ${BOARD_LIMIT} mais recentes; use os filtros)` : ""}
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <nav className="seg" aria-label="Visualização">
            <Link href="/contatos">Lista</Link>
            <Link href="/contatos/quadro" aria-current="page">
              Quadro
            </Link>
          </nav>
          <Link href="/contatos/novo" className="btn primary">
            <Icon name="plus" /> Novo contato
          </Link>
        </div>
      </div>

      <nav className="chips" aria-label="Filtrar por etiqueta">
        <Link href={hrefFor({ ...f, tag: undefined })} className="chip" aria-current={!f.tag}>
          Todas as etiquetas
        </Link>
        {tags.map((t) => (
          <Link
            key={t.id}
            href={hrefFor({ ...f, tag: t.id })}
            className="chip"
            aria-current={f.tag === t.id}
            data-c={t.color}
          >
            <span className="dot" data-c={t.color} aria-hidden="true" />
            {t.name}
          </Link>
        ))}
      </nav>

      <form className="card toolbar" role="search">
        {f.tag && <input type="hidden" name="tag" value={f.tag} />}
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
          <span className="hide-sm">Origem</span>
          <select name="origem" defaultValue={f.source ?? ""} aria-label="Origem">
            <option value="">Todas as origens</option>
            {CONTACT_SOURCE.map((k) => (
              <option key={k} value={k}>
                {SOURCE_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" type="submit">
            Filtrar
          </button>
          {filtered && (
            <Link href="/contatos/quadro" className="btn ghost">
              Limpar
            </Link>
          )}
        </div>
      </form>

      <Board cards={cards} />
    </>
  );
}
