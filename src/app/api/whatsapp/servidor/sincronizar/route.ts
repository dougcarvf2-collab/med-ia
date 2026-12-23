import { createAdminClient } from "@/infrastructure/supabase/admin";
import { isWorker, syncWorker, workerInput } from "@/modules/whatsapp/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Troca com o conector do WhatsApp (connector/). Só com a senha do conector. */
export async function POST(req: Request) {
  if (!isWorker(req.headers.get("authorization"))) return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = workerInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  return Response.json({ results: await syncWorker(createAdminClient(), parsed.data) });
}
