import type { Metadata } from "next";
import Link from "next/link";
import { requireOrgSession } from "@/core/auth/session";
import { can } from "@/core/permissions";
import { createAdminClient } from "@/infrastructure/supabase/admin";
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
import { TagOptions } from "@/modules/crm/ui/tag-options";
import { listLabels } from "@/modules/whatsapp/labels";
import { Avatar } from "@/shared/ui/avatar";
import { TagBadge, WhatsAppLabelBadge } from "@/shared/ui/badge";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Icon } from "@/shared/ui/icons";
import { NativeSelect, SearchInput } from "@/shared/ui/input";
import { EmptyState, FilterChips, PageHeader, Pager, Segmented } from "@/shared/ui/page-parts";
import { Table, Td, Th, Tr } from "@/shared/ui/table";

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
  const edit = can(s.role, "crm:edit");
  const raw = await searchParams;
  const one = (k: string) => (Array.isArray(raw[k]) ? raw[k][0] : raw[k]);
  const f = listFilters.parse({
    q: one("q") ?? "",
    status: one("status") || undefined,
    tag: one("tag") || undefined,
    page: one("page") ?? 1,
  });
  const [{ rows, total, tags }, st, labels] = await Promise.all([
    listContacts(s.org.id, f),
    contactStats(s.org.id),
    listLabels(createAdminClient(), s.org.id),
  ]);
  const labelName = new Map(labels.map((l) => [l.id, l.name]));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(f.q || f.status || f.tag);

  return (
    <>
      <PageHeader
        title="Contatos"
        description={`${total} ${total === 1 ? "contato" : "contatos"} ${
          filtered ? (total === 1 ? "encontrado" : "encontrados") : total === 1 ? "cadastrado" : "cadastrados"
        }`}
      >
        {edit && (
          <>
            <Segmented
              label="Visualização"
              items={[
                { href: "/contatos", label: "Lista", active: true },
                { href: "/contatos/quadro", label: "Quadro", active: false },
              ]}
            />
            <Link href="/contatos/novo" className={buttonVariants()}>
              <Icon name="plus" /> Novo contato
            </Link>
          </>
        )}
      </PageHeader>

      <FilterChips
        label="Filtrar por situação"
        items={[
          { href: hrefFor({ q: f.q, tag: f.tag }), label: "Todos", active: !f.status, count: st.total },
          ...CONTACT_STATUS.map((k) => ({
            href: hrefFor({ q: f.q, tag: f.tag, status: k }),
            label: STATUS_LABEL[k],
            active: f.status === k,
            count: st[k],
          })),
        ]}
      />

      <Card className="overflow-hidden">
        <form
          className="grid gap-3 border-b p-4 sm:grid-cols-[minmax(0,1fr)_220px_auto]"
          role="search"
          aria-label="Filtrar contatos"
        >
          {f.status && <input type="hidden" name="status" value={f.status} />}
          <SearchInput
            name="q"
            defaultValue={f.q}
            placeholder="Nome ou telefone"
            aria-label="Buscar por nome ou telefone"
          />
          <NativeSelect name="tag" defaultValue={f.tag ?? ""} aria-label="Etiqueta">
            <TagOptions tags={tags} labels={labels} />
          </NativeSelect>
          <div className="flex gap-2">
            <Button variant="outline" type="submit">
              Filtrar
            </Button>
            {filtered && (
              <Link href="/contatos" className={buttonVariants({ variant: "ghost" })}>
                Limpar
              </Link>
            )}
          </div>
        </form>

        {rows.length === 0 ? (
          <EmptyState
            icon={filtered ? "search" : "users"}
            title={filtered ? "Nenhum contato encontrado" : "Nenhum contato ainda"}
            action={
              !filtered &&
              edit && (
                <Link href="/contatos/novo" className={buttonVariants()}>
                  <Icon name="plus" /> Cadastrar contato
                </Link>
              )
            }
          >
            {filtered
              ? "Tente outro nome ou telefone, ou limpe os filtros."
              : !edit
                ? "Aqui aparecem os contatos das suas conversas e dos horários marcados com você."
                : "Cadastre o primeiro contato ou conecte o WhatsApp em Configurações: a agenda do celular e quem escrever para a clínica entram aqui sozinhos."}
          </EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Nome</Th>
                <Th className="hidden md:table-cell">Telefone</Th>
                <Th>Situação</Th>
                <Th className="hidden md:table-cell">Etiquetas</Th>
                <Th className="hidden lg:table-cell">Cadastro</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <Tr key={c.id} className="relative">
                  <Td>
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={c.name} size="sm" />
                      <span className="flex min-w-0 flex-col">
                        <Link
                          href={`/contatos/${c.id}`}
                          className="font-medium after:absolute after:inset-0 hover:text-primary"
                        >
                          {c.name}
                        </Link>
                        <span className="text-xs text-muted-foreground tabular-nums md:hidden">
                          {formatPhone(c.phone)}
                        </span>
                      </span>
                    </div>
                  </Td>
                  <Td className="hidden whitespace-nowrap tabular-nums md:table-cell">{formatPhone(c.phone)}</Td>
                  <Td>
                    <StatusBadge status={c.status} />
                  </Td>
                  <Td className="hidden md:table-cell">
                    <div className="flex flex-wrap gap-1">
                      {c.labelIds.map((id) => (
                        <WhatsAppLabelBadge key={id}>{labelName.get(id)}</WhatsAppLabelBadge>
                      ))}
                      {c.tags.map((t) => (
                        <TagBadge key={t.id} color={t.color}>
                          {t.name}
                        </TagBadge>
                      ))}
                    </div>
                  </Td>
                  <Td className="hidden whitespace-nowrap text-muted-foreground tabular-nums lg:table-cell">
                    {new Date(c.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pager page={f.page} pages={pages} href={(page) => hrefFor({ ...f, page })} />
      </Card>
    </>
  );
}
