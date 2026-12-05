// Màn hình draft: chọn 5 lá mỗi lần.
import { useEffect, useState } from "react";
import { CardZoom } from "./CardZoom.tsx";
import type { Room } from "@colyseus/sdk";
import { ClientMsg, type DraftView } from "@duel/shared";
import { t, type Lang } from "./i18n.ts";
import { CardPic, CardTile, countTypes, sortCards } from "./cards.tsx";
import { PackPhase } from "./Packs.tsx";

export function useNow(interval = 500): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(h);
  }, [interval]);
  return now;
}

export function Countdown({ deadline, lang }: { deadline: number | null; lang: Lang }) {
  const now = useNow();
  if (deadline == null) return null;
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");
  return (
    <span className={`countdown ${left <= 15 ? "urgent" : ""}`} aria-label={t(lang, "timeLeft")}>
      {mm}:{ss}
    </span>
  );
}

export function DraftScreen({ view, room, lang }: { view: DraftView; room: Room; lang: Lang }) {
  const [zoomId, setZoomId] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const packKey = view.pack?.join(",") ?? "";
  // Gói mới thì bỏ chọn cũ.
  useEffect(() => setChosen([]), [packKey]);

  function toggle(id: string) {
    if (!view.canPick) return;
    setChosen((cur) =>
      cur.includes(id) ? cur.filter((c) => c !== id) : cur.length < view.pickCount ? [...cur, id] : cur,
    );
  }

  // Chọn ngẫu nhiên cho đủ số lá còn thiếu (giữ các lá đã chọn), rồi bấm Xác nhận.
  function randomPick() {
    if (!view.canPick || !view.pack) return;
    const rest = view.pack.filter((id) => !chosen.includes(id));
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    setChosen([...chosen, ...rest.slice(0, Math.max(0, view.pickCount - chosen.length))]);
  }

  function confirm() {
    room.send(ClientMsg.Pick, chosen);
    setChosen([]);
  }

  const stepLabel = t(lang, view.mode === "pass" ? "round" : view.mode === "tower" ? "turn" : view.mode === "auction" ? "lot" : "packNo");
  const modeLabel = t(
    lang,
    view.mode === "pass" ? "modePass" : view.mode === "open" ? "modeOpen" : view.mode === "tower" ? "modeTower" : view.mode === "auction" ? "modeAuction" : "modeSealed",
  );
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.nickname ?? "?";
  const counts = countTypes(view.pool);
  const picker = view.players.find((p) => p.picking);

  // Đầu draft: màn chọn và xé pack.
  if (view.packs) return <PackPhase view={view} room={room} lang={lang} />;

  return (
    <div className="draft">
      {zoomId && <CardZoom id={zoomId} lang={lang} onClose={() => setZoomId(null)} />}
      <div className="draft-bar card">
        <strong>
          {modeLabel} · {stepLabel} {view.step}/{view.totalSteps}
          {view.towerLeft != null && (
            <span className="muted small">
              {" "}
              · {view.towerLeft} {t(lang, "towerLeft")}
            </span>
          )}
        </strong>
        <ul className="strip">
          {view.players.map((p) => (
            <li key={p.id} className={`chip ${p.picking || (p.points != null && !p.bid && !p.full) ? "active" : ""}`}>
              <span>{p.nickname}</span>
              <span className="muted">
                {p.poolSize} {t(lang, "cardsShort")}
                {view.mode === "pass" && p.waiting > 0 ? ` · ${p.waiting} ${t(lang, "packsWaiting")}` : ""}
                {p.points != null && ` · ${p.points} ${t(lang, "points")} · ${p.full ? t(lang, "full") : p.bid ? t(lang, "bidDone") : t(lang, "bidWaiting")}`}
              </span>
            </li>
          ))}
        </ul>
        <Countdown deadline={view.deadline} lang={lang} />
      </div>

      {view.auction ? (
        <AuctionPanel view={view} lang={lang} room={room} nameOf={nameOf} onZoom={setZoomId} />
      ) : view.pack && view.pack.length > 0 ? (
        <>
          <div className="draft-head">
            <p>
              {view.canPick
                ? `${t(lang, "pickN").replace("{n}", String(view.pickCount))} (${chosen.length}/${view.pickCount})`
                : picker
                  ? t(lang, "waitingFor").replace("{name}", picker.nickname)
                  : t(lang, "waitingPack")}
            </p>
            {view.canPick && view.mode === "tower" && <span className="muted small">{t(lang, "towerHint")}</span>}
            {view.canPick && (
              <span className="draft-actions">
                <button type="button" onClick={randomPick} disabled={chosen.length >= Math.min(view.pickCount, view.pack.length)}>
                  {t(lang, "randomPick")}
                </button>
                <button type="button" className="primary" disabled={chosen.length !== view.pickCount} onClick={confirm}>
                  {t(lang, "confirmPick")}
                </button>
              </span>
            )}
          </div>
          <div className="tiles">
            {sortCards(view.pack, lang).map((id) => (
              <CardTile key={id} id={id} lang={lang} onZoom={setZoomId} selected={chosen.includes(id)} onClick={() => toggle(id)} />
            ))}
          </div>
        </>
      ) : (
        <p className="card notice">{t(lang, "waitingPack")}</p>
      )}

      <section className="card">
        <h2>
          {t(lang, "yourPool")} · {view.pool.length} {t(lang, "cardsShort")}
          <span className="muted small">
            {" "}
            ({t(lang, "monster")} {counts.monster} · {t(lang, "fusion")} {counts.fusion} · {t(lang, "spell")} {counts.spell} ·{" "}
            {t(lang, "trap")} {counts.trap})
          </span>
        </h2>
        <div className="pics small-pics">
          {sortCards(view.pool, lang).map((id) => (
            <CardPic key={id} id={id} lang={lang} onZoom={setZoomId} />
          ))}
        </div>
      </section>
    </div>
  );
}

/** Auction Draft: xem lô 5 lá, đặt giá kín. */
function AuctionPanel({
  view,
  lang,
  room,
  nameOf,
  onZoom,
}: {
  view: DraftView;
  lang: Lang;
  room: Room;
  nameOf: (id: string) => string;
  onZoom: (id: string) => void;
}) {
  const a = view.auction!;
  const lot = view.pack ?? [];
  const full = view.pool.length >= 40;
  const lotsLeft = Math.max(0, Math.ceil((40 - view.pool.length) / 5));
  const [amount, setAmount] = useState(0);
  const lotKey = lot.join(",");
  useEffect(() => setAmount(0), [lotKey]);
  const fair = lotsLeft > 0 ? Math.floor(a.points / lotsLeft) : 0;
  const quick = [...new Set([0, Math.floor(fair / 2), fair, Math.min(a.points, fair * 2), a.points])].filter((x) => x <= a.points);
  const canBid = !full && a.myBid == null && lot.length > 0;
  return (
    <>
      <div className="draft-head auction-head">
        <p>
          {t(lang, "yourPoints").replace("{n}", String(a.points))}
          {!full && <span className="muted"> · {t(lang, "lotsNeeded").replace("{n}", String(lotsLeft))}</span>}
        </p>
        {a.last && (
          <p className="muted small">
            {t(lang, "lastLot").replace("{name}", nameOf(a.last.winner)).replace("{n}", String(a.last.price))} (
            {Object.entries(a.last.bids)
              .map(([id, b]) => `${nameOf(id)} ${b}`)
              .join(" · ")}
            )
          </p>
        )}
      </div>
      {lot.length > 0 && (
        <div className="tiles">
          {sortCards(lot, lang).map((id) => (
            <CardTile key={id} id={id} lang={lang} onZoom={onZoom} />
          ))}
        </div>
      )}
      <div className="card auction-bid">
        {full ? (
          <p>{t(lang, "youFull")}</p>
        ) : a.myBid != null ? (
          <p>{t(lang, "bidPlaced").replace("{n}", String(a.myBid))}</p>
        ) : (
          <form
            className="bid-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (canBid) room.send(ClientMsg.Bid, amount);
            }}
          >
            <label>
              {t(lang, "bidFor")}
              <input
                type="number"
                min={0}
                max={a.points}
                step={1}
                value={amount}
                onChange={(e) => setAmount(Math.max(0, Math.min(a.points, Math.floor(Number(e.target.value) || 0))))}
              />
            </label>
            <div className="seg">
              {quick.map((q) => (
                <button key={q} type="button" className={amount === q ? "on" : ""} onClick={() => setAmount(q)}>
                  {q}
                </button>
              ))}
            </div>
            <button type="submit" className="primary" disabled={!canBid}>
              {t(lang, "placeBid")}
            </button>
          </form>
        )}
      </div>
    </>
  );
}
