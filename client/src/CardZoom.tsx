import { useEffect, useId, useRef } from "react";
import { CARD_BY_ID, cardText } from "@duel/shared";
import { cardImage, typeLine } from "./cards.tsx";
import { t, type Lang } from "./i18n.ts";

export function CardZoom({ id, lang, onClose }: { id: string; lang: Lang; onClose: () => void }) {
  const card = CARD_BY_ID.get(id);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    closeRef.current?.focus();
    return () => dialog.close();
  }, [id]);

  if (!card) return null;
  const isMonster = card.type === "monster" || card.type === "fusion";
  return (
    <dialog
      ref={dialogRef}
      className="zoom-overlay"
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <article className={`zoom-card ${card.type}`}>
        <header>
          <h2 id={titleId}>{card.name[lang]}</h2>
          <button ref={closeRef} type="button" className="ghost" aria-label={t(lang, "closeZoom")} onClick={onClose}>×</button>
        </header>
        <img className="zoom-image" src={cardImage(card.id)} alt={card.name[lang]} width={600} height={800} />
        {isMonster && <div className="tile-level">{"★".repeat(card.level)}</div>}
        <div className="muted">
          {card.type === "monster" && `${t(lang, "monster")} · `}
          {typeLine(card, lang)}
        </div>
        <div className="zoom-effects">
          {cardText(card, lang).map((line, i) => <p key={i}>{line}</p>)}
        </div>
        {isMonster && <strong className="zoom-stats">ATK {card.atk} / DEF {card.def}</strong>}
      </article>
    </dialog>
  );
}
