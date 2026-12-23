import { createAdminClient } from "@/infrastructure/supabase/admin";
import { pairExtension } from "@/modules/whatsapp/web-sync";

export const dynamic = "force-dynamic";

/** A extensão troca o código de Configurações por um token próprio. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
  const r = await pairExtension(createAdminClient(), body?.code);
  if (!r) return Response.json({ error: "Código inválido ou vencido. Gere outro em Configurações." }, { status: 400 });
  return Response.json(r);
}
