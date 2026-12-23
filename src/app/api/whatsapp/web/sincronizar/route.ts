import { createAdminClient } from "@/infrastructure/supabase/admin";
import { syncInput } from "@/modules/whatsapp/web";
import { connectionByToken, syncExtension } from "@/modules/whatsapp/web-sync";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Troca periódica com a extensão do WhatsApp Web. Só com o token recebido na conexão. */
export async function POST(req: Request) {
  const db = createAdminClient();
  try {
    const conn = await connectionByToken(db, req.headers.get("authorization"));
    if (!conn) return Response.json({ error: "unauthorized" }, { status: 401 });
    const parsed = syncInput.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
    return Response.json(await syncExtension(db, conn, parsed.data));
  } catch (e) {
    // A extensão tenta de novo; o que já foi gravado é ignorado na repetição.
    console.error("whatsapp_web_sync_failed", (e as Error).message);
    return Response.json({ error: "retry" }, { status: 500 });
  }
}
