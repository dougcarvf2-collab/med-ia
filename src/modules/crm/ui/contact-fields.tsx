import { CONTACT_SOURCE, CONTACT_STATUS, SOURCE_LABEL, STATUS_LABEL, formatPhone } from "../schema";

type Values = {
  name?: string;
  phone?: string;
  email?: string | null;
  status?: string;
  source?: string;
  notes?: string | null;
};

/** Campos do contato, usados no cadastro e na edição. */
export function ContactFields({ v = {} }: { v?: Values }) {
  return (
    <>
      <div className="grid2">
        <label className="field">
          Nome
          <input name="name" defaultValue={v.name} autoComplete="off" required minLength={2} maxLength={120} />
        </label>
        <label className="field">
          Telefone (WhatsApp)
          <input
            name="phone"
            type="tel"
            inputMode="tel"
            placeholder="(11) 99999-0000"
            defaultValue={v.phone ? formatPhone(v.phone) : undefined}
            required
          />
        </label>
        <label className="field">
          <span className="lbl">
            E-mail <span className="hint">opcional</span>
          </span>
          <input name="email" type="email" defaultValue={v.email ?? undefined} autoComplete="off" />
        </label>
        <label className="field">
          Situação
          <select name="status" defaultValue={v.status ?? "novo"}>
            {CONTACT_STATUS.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Origem
          <select name="source" defaultValue={v.source ?? "manual"}>
            {CONTACT_SOURCE.map((s) => (
              <option key={s} value={s}>
                {SOURCE_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        <span className="lbl">
          Observações administrativas <span className="hint">sem informação clínica: o CRM não é prontuário</span>
        </span>
        <textarea name="notes" defaultValue={v.notes ?? undefined} maxLength={2000} />
      </label>
    </>
  );
}

export function StatusBadge({ status }: { status: keyof typeof STATUS_LABEL }) {
  return <span className={`st st-${status}`}>{STATUS_LABEL[status]}</span>;
}
