// Xếp deck: chọn đúng 30 lá từ bài đã draft (ít hơn nếu không đủ lá thường). Fusion tự vào Extra Deck.
import { useState } from "react";
import { CardZoom } from "./CardZoom.tsx";
import type { Room } from "@colyseus/sdk";
import { ClientMsg, deckTarget, type DeckView } from "@duel/shared";
import { t, type Lang } from "./i18n.ts";
import { CardPic, countTypes, sortCards } from "./cards.tsx";

export function DeckBuilder({ view, room, lang, locked }: { view: DeckView; room: Room; lang: Lang; locked: boolean }) {
  const [zoomId, setZoomId] = useState<string | null>(null);
  const inDeck = new Set(view.deck);
  const side = view.pool.filter((c) => !inDeck.has(c));
  const editable = !locked && !view.ready;
  const counts = countTypes(view.deck);
  // Thường là 30; nếu lỡ lấy nhiều Fusion mà không đủ lá thường thì dùng hết số lá thường đang có.
  const DECK_SIZE = deckTarget(view.pool.length);
  const short = DECK_SIZE < 30;

  const send = (deck: string[]) => room.send(ClientMsg.SetDeck, deck);
  const add = (id: string) => editable && view.deck.length < DECK_SIZE && send([...view.deck, id]);
  const remove = (id: string) => editable && send(view.deck.filter((c) => c !== id));

  /** Tự điền cho đủ 30 theo thứ tự trong danh sách (quái trước, rồi Spell, rồi Trap). */
  function autoFill() {
    const missing = DECK_SIZE - view.deck.length;
    if (missing <= 0) return;
    send([...view.deck, ...sortCards(side, lang).slice(0, missing)]);
  }

  return (
    <div className="deckbuild">
      {zoomId && <CardZoom id={zoomId} lang={lang} onClose={() => setZoomId(null)} />}
      <div className="draft-bar card">
        <strong>{t(lang, "buildDeck")}</strong>
        <ul className="strip">
          {view.players.map((p) => (
            <li key={p.id} className={`chip ${p.ready ? "active" : ""}`}>
              <span>{p.nickname}</span>
              <span className="muted">{p.ready ? t(lang, "ready") : t(lang, "building")}</span>
            </li>
          ))}
        </ul>
      </div>
      {view.draftedBy && <p className="muted">{t(lang, "backDraftFrom").replace("{name}", view.draftedBy)}</p>}

      <div className="deck-cols">
        <section className="card">
          <h2>
            {t(lang, "pool")} · {side.length}
          </h2>
          <p className="muted small">{t(lang, "clickToAdd")}</p>
          <div className="pics">
            {sortCards(side, lang).map((id) => (
              <CardPic key={id} id={id} lang={lang} onZoom={setZoomId} onClick={editable ? () => add(id) : undefined} dim={editable && view.deck.length >= DECK_SIZE} />
            ))}
          </div>
        </section>

        <section className={`card ${view.deck.length === DECK_SIZE ? "full" : ""}`}>
          <h2>
            {t(lang, "mainDeck")} · {view.deck.length}/{DECK_SIZE}
          </h2>
          <p className="muted small">
            {t(lang, "monster")} {counts.monster} · {t(lang, "spell")} {counts.spell} · {t(lang, "trap")} {counts.trap}
            {editable && ` · ${t(lang, "clickToRemove")}`}
          </p>
          {short && <p className="notice-warn small">{t(lang, "shortDeck").replace("{n}", String(DECK_SIZE))}</p>}
          <div className="pics">
            {sortCards(view.deck, lang).map((id) => (
              <CardPic key={id} id={id} lang={lang} onZoom={setZoomId} onClick={editable ? () => remove(id) : undefined} />
            ))}
          </div>
          <h2>
            {t(lang, "extraDeck")} · {view.extra.length}
          </h2>
          <div className="pics">
            {sortCards(view.extra, lang).map((id) => (
              <CardPic key={id} id={id} lang={lang} onZoom={setZoomId} />
            ))}
          </div>
        </section>
      </div>

      {!locked && (
        <div className="actions">
          {editable && view.deck.length < DECK_SIZE && (
            <button type="button" className="ghost" onClick={autoFill}>
              {t(lang, "autoFill")}
            </button>
          )}
          <button
            type="button"
            className={view.ready ? "ghost" : "primary"}
            disabled={!view.ready && view.deck.length !== DECK_SIZE}
            onClick={() => room.send(ClientMsg.Ready, !view.ready)}
          >
            {view.ready ? t(lang, "unready") : t(lang, "readyBtn")}
          </button>
          {!view.ready && view.deck.length !== DECK_SIZE && (
            <span className="muted">{t(lang, "needExactly").replace("{n}", String(DECK_SIZE))}</span>
          )}
        </div>
      )}
    </div>
  );
}
