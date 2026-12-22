"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { setContactStatus } from "../actions";
import { CONTACT_STATUS, SOURCE_LABEL, STATUS_LABEL, formatPhone, type ContactStatus } from "../schema";
import type { BoardCard } from "../queries";

/**
 * Quadro (kanban) de contatos por situação. No computador, arraste o cartão para outra coluna;
 * no celular, use "Mover para". A gravação usa a mesma ação da ficha (RLS no banco).
 */
export function Board({ cards }: { cards: BoardCard[] }) {
  const [, start] = useTransition();
  const [over, setOver] = useState<ContactStatus | null>(null);
  const [view, move] = useOptimistic(cards, (list, m: { id: string; status: ContactStatus }) =>
    list.map((c) => (c.id === m.id ? { ...c, status: m.status } : c)),
  );

  function moveTo(id: string, status: ContactStatus) {
    const card = view.find((c) => c.id === id);
    if (!card || card.status === status) return;
    start(async () => {
      move({ id, status });
      const f = new FormData();
      f.set("id", id);
      f.set("status", status);
      await setContactStatus(f);
    });
  }

  return (
    <div className="board">
      {CONTACT_STATUS.map((st) => {
        const col = view.filter((c) => c.status === st);
        return (
          <section
            key={st}
            className={over === st ? "col over" : "col"}
            data-s={st}
            aria-label={STATUS_LABEL[st]}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(st);
            }}
            onDragLeave={() => setOver((o) => (o === st ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              moveTo(e.dataTransfer.getData("text/plain"), st);
            }}
          >
            <header className="col-h">
              <span className={`st st-${st}`}>{STATUS_LABEL[st]}</span>
              <b className="mono small mut">{col.length}</b>
            </header>
            <div className="col-body">
              {col.length === 0 && <p className="small mut col-empty">Arraste um contato para cá</p>}
              {col.map((c) => (
                <article
                  key={c.id}
                  className="kcard"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", c.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                >
                  <Link href={`/contatos/${c.id}`} className="kcard-name ell">
                    {c.name}
                  </Link>
                  <span className="small mut mono">{formatPhone(c.phone)}</span>
                  {c.tags.length > 0 && (
                    <div className="row" style={{ gap: 4 }}>
                      {c.tags.map((t) => (
                        <span key={t.id} className="tag" data-c={t.color}>
                          {t.name}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="kcard-f">
                    <span className="small mut">{SOURCE_LABEL[c.source as keyof typeof SOURCE_LABEL] ?? c.source}</span>
                    <select
                      aria-label={`Mover ${c.name} para`}
                      value={c.status}
                      onChange={(e) => moveTo(c.id, e.target.value as ContactStatus)}
                    >
                      {CONTACT_STATUS.map((k) => (
                        <option key={k} value={k}>
                          {STATUS_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
