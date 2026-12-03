// Màn hình draft: chọn 5 lá mỗi lần.
import { useEffect, useState } from "react";
import { CardZoom } from "./CardZoom.tsx";
import type { Room } from "@colyseus/sdk";
import { ClientMsg, type DraftView } from "@duel/shared";
import { t, type Lang } from "./i18n.ts";
import { CardRow, CardTile, countTypes, sortCards } from "./cards.tsx";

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

  function confirm() {
    room.send(ClientMsg.Pick, chosen);
    setChosen([]);
  }

  const stepLabel = view.mode === "pass" ? t(lang, "round") : t(lang, "packNo");
  const counts = countTypes(view.pool);
  const picker = view.players.find((p) => p.picking);

  return (
    <div className="draft">
      {zoomId && <CardZoom id={zoomId} lang={lang} onClose={() => setZoomId(null)} />}
      <div className="draft-bar card">
        <strong>
          {view.mode === "pass" ? t(lang, "modePass") : t(lang, "modeOpen")} · {stepLabel} {view.step}/{view.totalSteps}
        </strong>
        <ul className="strip">
          {view.players.map((p) => (
            <li key={p.id} className={`chip ${p.picking ? "active" : ""}`}>
              <span>{p.nickname}</span>
              <span className="muted">
                {p.poolSize} {t(lang, "cardsShort")}
                {view.mode === "pass" && p.waiting > 0 ? ` · ${p.waiting} ${t(lang, "packsWaiting")}` : ""}
              </span>
            </li>
          ))}
        </ul>
        <Countdown deadline={view.deadline} lang={lang} />
      </div>

      {view.pack && view.pack.length > 0 ? (
        <>
          <div className="draft-head">
            <p>
              {view.canPick
                ? `${t(lang, "pickN").replace("{n}", String(view.pickCount))} (${chosen.length}/${view.pickCount})`
                : picker
                  ? t(lang, "waitingFor").replace("{name}", picker.nickname)
                  : t(lang, "waitingPack")}
            </p>
            {view.canPick && (
              <button type="button" className="primary" disabled={chosen.length !== view.pickCount} onClick={confirm}>
                {t(lang, "confirmPick")}
              </button>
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
        <ul className="rows">
          {sortCards(view.pool, lang).map((id) => (
            <CardRow key={id} id={id} lang={lang} onZoom={setZoomId} />
          ))}
        </ul>
      </section>
    </div>
  );
}
