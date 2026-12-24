import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { RuleForm } from "@/modules/automacoes/rule-form";
import { MODELS } from "@/modules/automacoes/schema";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Nova automação" };

export default async function NewRulePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await requireOrgSession("automations:manage");
  const { modelo } = await searchParams;
  const model = typeof modelo === "string" && Object.hasOwn(MODELS, modelo) ? MODELS[modelo].rule : null;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <PageHeader title="Nova automação" back={{ href: "/automacoes", label: "Automações" }} />
      <RuleForm orgId={s.org.id} rule={model ?? { kind: "agendamento" }} />
    </div>
  );
}
