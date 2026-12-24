import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { PLANS } from "@/core/permissions";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { assistantReport, assistantSettings, listFaq, monthUsage, openQuestions } from "@/modules/ai-engine/queries";
import { aiReady } from "@/modules/ai-engine/runner";
import { AssistantCard, FaqCard, QuestionsCard, ReportSection } from "@/modules/ai-engine/ui";
import { Card } from "@/shared/ui/card";
import { EmptyState, PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Assistente" };

export default async function AssistantPage() {
  const s = await requireOrgSession("ai:manage");
  if (!PLANS[s.org.plan].ai)
    return (
      <div className="flex w-full max-w-3xl flex-col gap-5">
        <PageHeader title="Assistente" description="Recepção e dúvidas simples no WhatsApp, com IA." />
        <Card>
          <EmptyState icon="bot" title="A assistente faz parte dos planos Premium e Alpha">
            No plano {PLANS[s.org.plan].label}, a equipe responde pelo Atendimento. Para mudar de plano, fale com a equipe
            MED.IA.
          </EmptyState>
        </Card>
      </div>
    );
  const db = createAdminClient();
  const [settings, usage, faq, questions, report] = await Promise.all([
    assistantSettings(db, s.org.id),
    monthUsage(db, s.org.id),
    listFaq(db, s.org.id),
    openQuestions(db, s.org.id),
    assistantReport(db, s.org.id),
  ]);
  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <PageHeader title="Assistente" description="Recepção e dúvidas simples no WhatsApp, com IA." />
      <ReportSection report={report} />
      {questions.length > 0 && <QuestionsCard items={questions} />}
      <FaqCard items={faq} />
      <AssistantCard settings={settings} ready={aiReady()} usage={usage} />
    </div>
  );
}
