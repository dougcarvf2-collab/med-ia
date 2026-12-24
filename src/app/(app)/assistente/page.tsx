import type { Metadata } from "next";
import { requireOrgSession } from "@/core/auth/session";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { assistantReport, assistantSettings, listFaq, monthUsage, openQuestions } from "@/modules/ai-engine/queries";
import { aiReady } from "@/modules/ai-engine/runner";
import { AssistantCard, FaqCard, QuestionsCard, ReportSection } from "@/modules/ai-engine/ui";
import { PageHeader } from "@/shared/ui/page-parts";

export const metadata: Metadata = { title: "Assistente" };

export default async function AssistantPage() {
  const s = await requireOrgSession("ai:manage");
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
