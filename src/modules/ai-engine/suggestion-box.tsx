import { discardSuggestion, sendSuggestion } from "./actions";
import { STOP_LABEL } from "./first-contact";
import { Button } from "@/shared/ui/button";
import { Form } from "@/shared/ui/form";
import { Textarea } from "@/shared/ui/input";

/** Resposta que a assistente escreveu e espera a equipe: enviar, mudar antes de enviar ou descartar. */
export function SuggestionBox({ item }: { item: { id: string; body: string; reason: string | null } }) {
  return (
    <section
      aria-label="Sugestão da assistente"
      className="relative flex max-h-[45%] shrink-0 flex-col gap-2 overflow-y-auto border-t bg-card px-3 py-2.5 sm:px-4"
    >
      <p className="text-[13px] leading-5">
        <strong className="font-semibold">Sugestão da assistente</strong>
        {item.reason && (
          <span className={item.reason === "urgencia" ? "font-medium text-destructive" : "text-muted-foreground"}>
            {" "}
            · {STOP_LABEL[item.reason] ?? item.reason}
          </span>
        )}
      </p>
      <Form action={sendSuggestion} submit="Enviar sugestão" size="sm" className="flex flex-col gap-2">
        <input type="hidden" name="id" value={item.id} />
        <Textarea
          name="body"
          rows={2}
          maxLength={4096}
          defaultValue={item.body}
          aria-label="Texto da sugestão"
          className="field-sizing-content max-h-40 min-h-16"
        />
      </Form>
      <form action={discardSuggestion} className="absolute right-3 bottom-2.5 sm:right-4">
        <input type="hidden" name="id" value={item.id} />
        <Button variant="ghost" size="sm" type="submit">
          Descartar
        </Button>
      </form>
    </section>
  );
}
