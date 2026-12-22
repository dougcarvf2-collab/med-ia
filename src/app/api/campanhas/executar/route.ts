import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { runDue } from "@/modules/campanhas/runner";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Agendador das campanhas: começa as agendadas que venceram e envia o próximo lote das que estão enviando.
 * Chame a cada 5 a 15 minutos (Vercel Cron, cron-job.org ou outro) com o cabeçalho
 * "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET configurado, a rota fica desligada.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) {
    return new Response("unauthorized", { status: 401 });
  }
  const r = await runDue(createAdminClient());
  return Response.json(r);
}
