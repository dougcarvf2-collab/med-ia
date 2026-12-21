import "server-only";
import { headers } from "next/headers";

/**
 * Endereço público do site, para os links de convite e de recuperação de senha.
 * Usa NEXT_PUBLIC_SITE_URL quando definida; senão, o endereço pelo qual o site foi acessado
 * (na Vercel, o domínio do deploy). O Supabase só aceita o link se o endereço estiver em
 * Authentication › URL Configuration › Redirect URLs.
 */
export async function siteUrl(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (env && !env.includes("localhost")) return env;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return env ?? "http://localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
