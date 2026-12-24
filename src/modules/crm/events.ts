import { SOURCE_LABEL, STATUS_LABEL, type ContactStatus } from "./schema";

export type EventKind = "created" | "updated" | "status_changed" | "tag_added" | "tag_removed" | "note";

/** Uma linha do histórico do contato, em português. */
export function describeEvent(e: { kind: EventKind; meta: Record<string, unknown> }): string {
  const st = (v: unknown) => STATUS_LABEL[v as ContactStatus] ?? String(v);
  switch (e.kind) {
    case "created":
      return `Contato cadastrado (${SOURCE_LABEL[e.meta.source as keyof typeof SOURCE_LABEL] ?? "manual"})`;
    case "status_changed":
      return `Situação: ${st(e.meta.from)} → ${st(e.meta.to)}`;
    case "updated": {
      const fields = ((e.meta.fields as string[]) ?? []).join(", ");
      return fields ? `Dados alterados: ${fields}` : "Dados alterados";
    }
    case "tag_added":
      return `Etiqueta adicionada: ${String(e.meta.tag)}`;
    case "tag_removed":
      return `Etiqueta removida: ${String(e.meta.tag)}`;
    case "note":
      return "Anotação";
  }
}
