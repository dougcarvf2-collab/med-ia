import type { NextRequest } from "next/server";
import { updateSession } from "@/infrastructure/supabase/middleware";

export function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/whatsapp/|api/campanhas/executar|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)",
  ],
};
