import { createAdminClient } from "@/infrastructure/supabase/admin";
import { teamMembers } from "@/modules/atendimento/queries";
import { listTags } from "@/modules/crm/queries";
import { listLabels } from "@/modules/whatsapp/labels";
import { Card, CardContent } from "@/shared/ui/card";
import { Form } from "@/shared/ui/form";
import { saveRule } from "./actions";
import { RuleFields } from "./rule-fields";
import type { Rule, RuleDraft } from "./schema";

/** Formulário de criar e de editar. Chame só depois de conferir "automations:manage". */
export async function RuleForm({ orgId, rule }: { orgId: string; rule: RuleDraft | Rule }) {
  const [tags, labels, members] = await Promise.all([
    listTags(orgId),
    listLabels(createAdminClient(), orgId),
    teamMembers(orgId),
  ]);
  const saved = "id" in rule ? rule : null;
  return (
    <Card>
      <CardContent>
        <Form action={saveRule} submit="Salvar automação">
          {saved && <input type="hidden" name="id" value={saved.id} />}
          <RuleFields rule={rule} tags={tags} labels={labels.map(({ id, name }) => ({ id, name }))} members={members} />
          <label className="flex items-center gap-2.5 border-t pt-5 font-medium">
            <input type="checkbox" name="active" defaultChecked={saved?.active ?? false} className="size-4 accent-primary" />
            Automação ligada
          </label>
        </Form>
      </CardContent>
    </Card>
  );
}
