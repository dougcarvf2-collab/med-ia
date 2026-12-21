import "server-only";
import { createAdminClient } from "@/infrastructure/supabase/admin";

export type InviteResult =
  | { ok: true; userId: string; mode: "email" | "link" | "existing"; link?: string }
  | { ok: false; error: string };

/**
 * Convida por e-mail. Se o e-mail não puder ser enviado (limite de envios do Supabase, SMTP fora),
 * gera o link de convite para quem convidou mandar por WhatsApp ou outro meio.
 * Se a pessoa já tem conta, devolve o usuário existente: ela entra com a senha que já tem.
 */
export async function inviteOrLink(email: string, fullName: string, redirectTo: string): Promise<InviteResult> {
  const admin = createAdminClient();
  const invited = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name: fullName }, redirectTo });
  if (!invited.error && invited.data.user) return { ok: true, userId: invited.data.user.id, mode: "email" };

  const code = (invited.error as { code?: string } | null)?.code ?? "";
  if (code === "email_exists" || /already been registered|already registered/i.test(invited.error?.message ?? "")) {
    const id = await findUserId(email);
    return id
      ? { ok: true, userId: id, mode: "existing" }
      : { ok: false, error: "Esse e-mail já tem conta, mas não foi possível localizá-la." };
  }

  // Falha no envio do e-mail: gera o link sem enviar nada.
  const gen = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: { data: { full_name: fullName }, redirectTo },
  });
  if (!gen.error && gen.data.user && gen.data.properties?.action_link) {
    return { ok: true, userId: gen.data.user.id, mode: "link", link: gen.data.properties.action_link };
  }
  console.error("invite_failed", code, (gen.error as { code?: string } | null)?.code);
  return { ok: false, error: "Não foi possível criar o convite. Tente de novo em alguns minutos." };
}

async function findUserId(email: string): Promise<string | null> {
  const admin = createAdminClient();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return null;
    const u = data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    if (u) return u.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

export function inviteMessage(r: Extract<InviteResult, { ok: true }>, email: string, what: string) {
  if (r.mode === "email") return `${what} Enviamos o convite para ${email}.`;
  if (r.mode === "existing") return `${what} ${email} já tinha conta e entra com a senha atual.`;
  return `${what} O e-mail não pôde ser enviado agora (limite de envios). Mande este link para ${email}; ele vale por 24 horas:`;
}
