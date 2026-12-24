/** O React limpa o formulário depois de toda ação, mesmo quando ela recusa: devolve o que a pessoa tinha escrito. */
export function keepValues(form: HTMLFormElement | null, data: FormData | null) {
  if (!form || !data) return;
  for (const el of form.elements) {
    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
      el.checked = data.getAll(el.name).includes(el.value);
    } else if (
      (el instanceof HTMLInputElement && !["hidden", "file"].includes(el.type)) ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement
    ) {
      const v = data.get(el.name);
      if (typeof v === "string") el.value = v;
    }
  }
}
