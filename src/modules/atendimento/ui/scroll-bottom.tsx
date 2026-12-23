"use client";

import { useEffect, useRef } from "react";

/** Lista de mensagens que abre no fim e acompanha mensagens novas se você já estava no fim. */
export function MessageList({ count, children }: { count: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [count]);
  return (
    <div
      ref={ref}
      className="flex flex-1 flex-col gap-2 overflow-y-auto p-4 sm:p-5"
      role="log"
      aria-live="polite"
      onScroll={(e) => {
        const el = e.currentTarget;
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
    >
      {children}
    </div>
  );
}
