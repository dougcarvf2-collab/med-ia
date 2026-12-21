"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Atualiza a caixa de entrada a cada poucos segundos enquanto a aba está visível. */
export function AutoRefresh({ seconds = 6 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
