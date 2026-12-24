/** Mesmo formato da extensão do Chrome (syncInput em src/modules/whatsapp/web.ts). */
export type OutStatus = "sent" | "delivered" | "read" | "failed";
export type SyncMessage = {
  waId: string;
  fromMe: boolean;
  phone: string;
  name: string | null;
  at: number;
  type: string;
  text: string | null;
  status: OutStatus | null;
};
export type SendResult = { id: number; ok: boolean; waId: string | null; error: string | null };
export type StatusChange = { waId: string; status: OutStatus };
/** Uma etiqueta do WhatsApp e quem está nela (labelsInput em src/modules/whatsapp/labels.ts). */
export type SyncLabel = { id: string; name: string; unresolved: number; people: { phone: string; name: string | null }[] };
export type SyncItem = {
  org: string;
  input: {
    state: "conectado" | "desconectado";
    phone: string | null;
    results: SendResult[];
    messages: SyncMessage[];
    statuses: StatusChange[];
    /** Foto completa das etiquetas, só quando algo mudou. */
    labels?: SyncLabel[];
  };
};
export type OutboxItem = { id: number; to: string[]; body: string };
export type SyncReply =
  | { state: string; outbox: OutboxItem[]; labels?: boolean }
  | { error: "bad_request" | "retry" | "lease_lost" };

/** Registro sem telefone nem texto de mensagem: só a clínica e o que aconteceu. */
export const log = (event: string, org?: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ event, ...(org ? { org } : {}), ...extra }));
