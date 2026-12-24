import { formatPhone } from "@/modules/crm/schema";
import { Badge } from "@/shared/ui/badge";
import { webOnline, type WebConnection } from "./web";

/** Colunas para mostrar o número da clínica em uma consulta a organizations. */
export const NUMBER_COLS =
  "web:whatsapp_web_connections(phone,state,last_seen_at),cloud:whatsapp_accounts(display_phone,status)";
export type ClinicNumber = {
  web: { phone: string | null; state: WebConnection["state"]; last_seen_at: string | null } | null;
  cloud: { display_phone: string; status: string } | null;
};

/** Cada clínica tem no máximo um WhatsApp; aqui aparece qual é e se está no ar. */
export function NumberCell({ web, cloud }: ClinicNumber) {
  const phone = web?.phone ?? (cloud?.status === "active" ? cloud.display_phone : null);
  if (!phone) return <Badge tone="wa">Não conectado</Badge>;
  const on = web?.phone ? webOnline(web) : true;
  return (
    <span className="flex flex-col items-start gap-1">
      <span className="whitespace-nowrap tabular-nums">{formatPhone(phone)}</span>
      <Badge tone={on ? "ok" : "er"}>{on ? "Conectado" : "Fora do ar"}</Badge>
    </span>
  );
}
