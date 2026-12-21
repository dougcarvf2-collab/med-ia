import "server-only";
import { createAdminClient } from "@/infrastructure/supabase/admin";

export type InviteResult =
  | { ok: true; userId: string; mode: "email" | "link" | "existing"; link?: string }
  | { ok: false; error: string };

/**
 * E-mails do Supabase só saem de verdade com SMTP próprio configurado (o envio padrão tem limite
 * de poucos e-mails por hora e não serve para produção). Ligue AUTH_EMAIL_ENABLED=true no servidor
 * depois de configurar o SMTP; até lá o convite gera um link para quem convidou mandar.
 */
export function authEmailEnabled() {
  return process.env.AUTH_EMAIL_ENABLED === "true";
}

type AuthUser = { id: string; email?: string; last_sign_in_at?: string | null };

/**
 * Cria o convite. Com e-mail ligado, envia; se o envio falhar (ou o e-mail estiver desligado),
 * gera o link de convite para mandar por WhatsApp ou outro meio.
 * Se a pessoa já tem conta e já entrou alguma vez, entra com a senha que tem.
 * Se tem conta mas nunca entrou (convite antigo que não chegou), gera um novo link para criar a senha.
 */
export async function inviteOrLink(email: string, fullName: string, redirectTo: string): Promise<InviteResult> {
  const admin = createAdminClient();
  let code = "";

  if (authEmailEnabled()) {
    const invited = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name: fullName }, redirectTo });
    if (!invited.error && invited.data.user) return { ok: true, userId: invited.data.user.id, mode: "email" };
    code = errCode(invited.error);
    if (isExists(invited.error)) return existing(email, redirectTo);
  }

  const gen = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: { data: { full_name: fullName }, redirectTo },
  });
  if (!gen.error && gen.data.user && gen.data.properties?.action_link) {
    return { ok: true, userId: gen.data.user.id, mode: "link", link: gen.data.properties.action_link };
  }
  if (isExists(gen.error)) return existing(email, redirectTo);
  console.error("invite_failed", code, errCode(gen.error));
  return { ok: false, error: "Não foi possível criar o convite. Tente de novo em alguns minutos." };
}

async function existing(email: string, redirectTo: string): Promise<InviteResult> {
  const user = await findUser(email);
  if (!user) return { ok: false, error: "Esse e-mail já tem conta, mas não foi possível localizá-la." };
  if (user.last_sign_in_at) return { ok: true, userId: user.id, mode: "existing" };
  // Nunca entrou: ninguém usa essa conta ainda, então é seguro gerar o link para criar a senha.
  const link = await recoveryLink(email, redirectTo);
  return link ? { ok: true, userId: user.id, mode: "link", link } : { ok: true, userId: user.id, mode: "existing" };
}

/** Link de acesso que leva a pessoa a criar uma nova senha. Não envia e-mail. */
export async function recoveryLink(email: string, redirectTo: string): Promise<string | null> {
  const { data, error } = await createAdminClient().auth.admin.generateLink({
    type: "recovery",
    email,
    options: { redirectTo },
  });
  if (error || !data.properties?.action_link) {
    console.error("recovery_link_failed", errCode(error));
    return null;
  }
  return data.properties.action_link;
}

function errCode(e: unknown) {
  return (e as { code?: string } | null)?.code ?? "";
}

function isExists(e: unknown) {
  return (
    errCode(e) === "email_exists" ||
    /already been registered|already registered/i.test((e as { message?: string } | null)?.message ?? "")
  );
}

async function findUser(email: string): Promise<AuthUser | null> {
  const admin = createAdminClient();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return null;
    const u = data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    if (u) return u;
    if (data.users.length < 200) return null;
  }
  return null;
}

export function inviteMessage(r: Extract<InviteResult, { ok: true }>, email: string, what: string) {
  if (r.mode === "email") return `${what} Enviamos o convite para ${email}.`;
  if (r.mode === "existing") return `${what} ${email} já tinha conta e entra com a senha atual.`;
  return `${what} Mande este link para ${email} criar a senha. Ele vale uma vez e expira; se vencer, gere outro em Equipe:`;
}
