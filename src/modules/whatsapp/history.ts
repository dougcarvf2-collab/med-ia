import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { chatMessage, messageDate, webBody, webMessageId } from "./web";
import { phoneVariants } from "./webhook";

/** Conversas e agenda que já estavam no celular, trazidas pelo conector depois da leitura do QR code. */
type Admin = ReturnType<typeof createAdminClient>;

/** Nome dado a quem o WhatsApp não identificou; é trocado quando o nome aparece. */
export const PROVISIONAL_NAME = /^WhatsApp \d{4}$/;
export function contactName(name: string | null | undefined, phone: string) {
  const known = name?.trim() ?? "";
  return known.length >= 2
    ? { name: known.slice(0, 120).trim(), provisional: false }
    : { name: `WhatsApp ${phone.slice(-4)}`, provisional: true };
}

const chat = z.object({
  phone: z.string().regex(/^[1-9]\d{7,14}$/),
  name: z
    .string()
    .transform((v) => v.replaceAll("\u0000", ""))
    .nullable(),
  unread: z.number().int().min(0).max(100_000),
  messages: z.array(chatMessage).min(1).max(50),
});
// Conferida uma a uma: uma conversa estranha não impede as outras de entrar.
export const chatsInput = z.array(z.unknown()).max(20);

export async function importChats(db: Admin, org: string, raw: z.infer<typeof chatsInput>) {
  const chats = raw.flatMap((r) => {
    const { data: c } = chat.safeParse(r);
    if (!c) return [];
    return [
      {
        phone: c.phone,
        phones: phoneVariants(c.phone),
        ...contactName(c.name, c.phone),
        unread: c.unread,
        messages: c.messages.map((m) => ({
          id: webMessageId(org, m.fromMe, m.waId),
          out: m.fromMe,
          at: messageDate(m.at).toISOString(),
          status: m.fromMe ? (m.status ?? "sent") : "received",
          ...webBody(m),
        })),
      },
    ];
  });
  if (chats.length < raw.length) console.error("whatsapp_history_skipped", raw.length - chats.length);
  const { error } = await db.rpc("import_whatsapp_chats", { p_org: org, p_chats: chats });
  if (error) console.error("whatsapp_history_failed", error.code);
  return !error;
}

const person = z.object({
  phone: z.string().regex(/^[1-9]\d{7,14}$/),
  name: z.string().transform((v) => v.replaceAll("\u0000", "").trim().slice(0, 120).trim()).pipe(z.string().min(2)),
});
export const contactsInput = z.array(z.unknown()).max(500);

/** Agenda do celular. Entra como contato de origem "agenda" quem ainda não está cadastrado. */
export async function importContacts(db: Admin, org: string, raw: z.infer<typeof contactsInput>) {
  const people = raw.flatMap((r) => person.safeParse(r).data ?? []);
  if (people.length < raw.length) console.error("whatsapp_contacts_skipped", raw.length - people.length);
  if (!people.length) return true;
  const { error } = await db.rpc("import_whatsapp_contacts", { p_org: org, p_people: people });
  if (error) console.error("whatsapp_contacts_failed", error.code);
  return !error;
}
