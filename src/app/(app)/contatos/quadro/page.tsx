import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { listBoard } from "@/modules/crm/queries";
import { BOARD_LIMIT, CONTACT_SOURCE, SOURCE_LABEL, boardFilters, type BoardFilters } from "@/modules/crm/schema";
import { Board } from "@/modules/crm/ui/board";
import { listLabels } from "@/modules/whatsapp/labels";
import { TagDot } from "@/shared/ui/badge";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icons";
import { NativeSelect, SearchInput } from "@/shared/ui/input";
import { FilterChips, PageHeader, Segmented } from "@/shared/ui/page-parts";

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
  const [{ cards, tags, truncated }, labels] = await Promise.all([
    listBoard(s.org.id, f),
    listLabels(createAdminClient(), s.org.id),
  ]);
  const filtered = Boolean(f.q || f.tag || f.source);

  return (
    <>
      <PageHeader
        title="Contatos"
        description={`${cards.length} ${cards.length === 1 ? "contato" : "contatos"} no quadro${
          truncated ? ` (os ${BOARD_LIMIT} mais recentes; use os filtros)` : ""
        }`}
      >
        <Segmented
          label="Visualização"
          items={[
            { href: "/contatos", label: "Lista", active: false },
            { href: "/contatos/quadro", label: "Quadro", active: true },
          ]}
        />
        <Link href="/contatos/novo" className={buttonVariants()}>
          <Icon name="plus" /> Novo contato
        </Link>
      </PageHeader>

      <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <FilterChips
          label="Filtrar por etiqueta"
          items={[
            { href: hrefFor({ ...f, tag: undefined }), label: "Todas as etiquetas", active: !f.tag },
            ...labels.map((l) => ({
              href: hrefFor({ ...f, tag: `wa:${l.id}` }),
              active: f.tag === `wa:${l.id}`,
              label: (
                <>
                  <Icon name="wa" size={14} />
                  {l.name}
                </>
              ),
            })),
            ...tags.map((t) => ({
              href: hrefFor({ ...f, tag: t.id }),
              active: f.tag === t.id,
              label: (
                <>
                  <TagDot color={t.color} />
                  {t.name}
                </>
              ),
            })),
          ]}
        />
        <form
          className="grid shrink-0 gap-2 sm:grid-cols-[minmax(0,240px)_190px_auto]"
          role="search"
          aria-label="Filtrar quadro"
        >
          {f.tag && <input type="hidden" name="tag" value={f.tag} />}
          <SearchInput
            name="q"
            defaultValue={f.q}
            placeholder="Nome ou telefone"
            aria-label="Buscar por nome ou telefone"
          />
          <NativeSelect name="origem" defaultValue={f.source ?? ""} aria-label="Origem">
            <option value="">Todas as origens</option>
            {CONTACT_SOURCE.map((k) => (
              <option key={k} value={k}>
                {SOURCE_LABEL[k]}
              </option>
            ))}
          </NativeSelect>
          <div className="flex gap-2">
            <Button variant="outline" type="submit">
              Filtrar
            </Button>
            {filtered && (
              <Link href="/contatos/quadro" className={buttonVariants({ variant: "ghost" })}>
                Limpar
              </Link>
            )}
          </div>
        </form>
      </div>

      <Board cards={cards} />
    </>
  );
}
