import { cancelScheduled, scheduleMessage } from "../actions";
import type { ScheduledRow } from "../queries";
import { Button } from "@/shared/ui/button";
import { Form } from "@/shared/ui/form";
import { Icon } from "@/shared/ui/icons";
import { Input, Textarea } from "@/shared/ui/input";

const TZ = "America/Sao_Paulo";
const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const field = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 16).replace(" ", "T");

/** Mensagens agendadas desta conversa, com editar e cancelar. */
export function ScheduledList({ id, items }: { id: string; items: ScheduledRow[] }) {
  if (!items.length) return null;
  return (
    <ul className="flex max-h-[30%] shrink-0 flex-col divide-y overflow-y-auto border-t bg-card" aria-label="Mensagens agendadas">
      {items.map((m) => (
        <li key={m.id} className="flex items-start gap-2 px-3 py-2 text-[13px] sm:px-4">
          <Icon name="clock" size={16} className="mt-1.5 shrink-0 text-muted-foreground" />
          <details className="min-w-0 flex-1" key={m.send_at + m.body}>
            <summary className="truncate py-1 marker:content-none">
              <span className={m.status === "falhou" ? "font-medium text-destructive" : "font-medium"}>
                {m.status === "falhou" ? `Não enviada (${when(m.send_at)}): WhatsApp desconectado` : when(m.send_at)}
              </span>{" "}
              · {m.body} <span className="text-primary underline underline-offset-2">Editar</span>
            </summary>
            <Form action={scheduleMessage} submit="Salvar" size="sm" className="flex flex-col gap-2 py-2">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="scheduled" value={m.id} />
              <Textarea name="body" rows={2} maxLength={4096} defaultValue={m.body} aria-label="Mensagem agendada" />
              <Input
                type="datetime-local"
                name="at"
                required
                defaultValue={field(m.send_at)}
                aria-label="Dia e hora do envio"
                className="h-9 w-auto self-start"
              />
            </Form>
          </details>
          <form action={cancelScheduled}>
            <input type="hidden" name="scheduled" value={m.id} />
            <Button variant="ghost" size="sm" type="submit">
              {m.status === "falhou" ? "Dispensar" : "Cancelar"}
            </Button>
          </form>
        </li>
      ))}
    </ul>
  );
}
