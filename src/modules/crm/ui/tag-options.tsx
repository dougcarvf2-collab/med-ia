import type { Tag } from "../queries";

/** Opções de etiqueta para os filtros: as do WhatsApp do celular e as do MED.IA. */
export function TagOptions({ tags, labels }: { tags: Tag[]; labels: { id: string; name: string }[] }) {
  return (
    <>
      <option value="">Todas as etiquetas</option>
      {labels.length > 0 && (
        <optgroup label="Etiquetas do WhatsApp">
          {labels.map((l) => (
            <option key={l.id} value={`wa:${l.id}`}>
              {l.name}
            </option>
          ))}
        </optgroup>
      )}
      {tags.length > 0 && (
        <optgroup label="Etiquetas do MED.IA">
          {tags.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
}
