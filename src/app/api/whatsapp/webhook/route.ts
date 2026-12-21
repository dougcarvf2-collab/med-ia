import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/infrastructure/supabase/admin";
import { applyStatus, ingestMessage } from "@/modules/whatsapp/ingest";
import { parseWebhook, verifySignature } from "@/modules/whatsapp/webhook";

export const dynamic = "force-dynamic";

/** Verificação do webhook no painel da Meta (hub.challenge). */
export function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === token) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("forbidden", { status: 403 });
}

/** Mensagens e status. Sem assinatura válida da Meta, nada é gravado. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET ?? "")) {
    return new NextResponse("invalid signature", { status: 401 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse("bad json", { status: 400 });
  }

  const { messages, statuses } = parseWebhook(body);
  const db = createAdminClient();
  try {
    for (const m of messages) await ingestMessage(db, m);
    for (const s of statuses) await applyStatus(db, s);
  } catch (e) {
    // 500 faz a Meta reenviar; mensagens já gravadas são ignoradas na repetição.
    console.error("whatsapp_webhook_failed", (e as Error).message);
    return new NextResponse("retry", { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
