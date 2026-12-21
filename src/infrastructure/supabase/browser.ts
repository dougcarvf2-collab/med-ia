import { createBrowserClient } from "@supabase/ssr";

/** Cliente do navegador. Usado só para receber a sessão dos links de convite e recuperação. */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}
