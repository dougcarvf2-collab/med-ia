/** Prazos de guarda das mensagens aceitos pelo banco (migração 0017). */
export const RETENTION_MONTHS = [6, 12, 24, 60] as const;
export const RETENTION_LABEL: Record<(typeof RETENTION_MONTHS)[number], string> = {
  6: "6 meses",
  12: "1 ano",
  24: "2 anos",
  60: "5 anos",
};
/** Espera antes de qualquer exclusão valer. */
export const WAIT_DAYS = 7;

export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

/** Quem responde pela privacidade no MED.IA. Vem da configuração do site; vazio, a página diz a quem recorrer. */
export function privacyContact() {
  const clean = (v: string | undefined) => v?.trim() || null;
  return {
    company: clean(process.env.PRIVACY_COMPANY),
    officer: clean(process.env.PRIVACY_OFFICER),
    email: clean(process.env.PRIVACY_EMAIL),
  };
}
