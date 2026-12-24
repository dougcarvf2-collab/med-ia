import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOrgSession } from "@/core/auth/session";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { deleteRule } from "@/modules/automacoes/actions";
import { getRule } from "@/modules/automacoes/queries";
import { RuleForm } from "@/modules/automacoes/rule-form";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Editar automação" };

export default async function EditRulePage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireOrgSession("automations:manage");
  const id = z.string().uuid().safeParse((await params).id);
  const rule = id.success ? await getRule(createAdminClient(), s.org.id, id.data) : null;
  if (!rule) notFound();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <PageHeader title={rule.name} back={{ href: "/automacoes", label: "Automações" }}>
        <details className="relative">
          <summary className="cursor-pointer list-none rounded-lg px-3 py-2 text-[13px] font-medium text-destructive hover:bg-accent">
            Apagar
          </summary>
          <form action={deleteRule} className="absolute right-0 z-10 mt-1 flex w-64 flex-col gap-3 rounded-xl border bg-card p-4 shadow-lg">
            <input type="hidden" name="id" value={rule.id} />
            <p className="text-[13px]">O histórico desta automação também é apagado. As mensagens enviadas continuam nas conversas.</p>
            <Button type="submit" variant="outline" size="sm" className="self-start text-destructive">
              <Icon name="trash" size={16} /> Apagar de vez
            </Button>
          </form>
        </details>
      </PageHeader>
      <RuleForm orgId={s.org.id} rule={rule} />
    </div>
  );
}
