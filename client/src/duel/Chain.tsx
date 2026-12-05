// Hiển thị chuỗi hiệu ứng (chain) kiểu Master Duel: khi có từ 2 lá trở lên trong chuỗi,
// các lá hiện to ở giữa sân, nối bằng dây xích và đánh số; sau đó thu gọn sang cạnh trái.
// Khi chuỗi giải xong, các mắt xích biến mất theo thứ tự ngược (số lớn nhất trước).
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { ChainLinkView } from "@duel/shared";
import { artId, cardImage } from "../cards.tsx";
import { cardName, dt } from "./text.ts";
import type { Lang } from "../i18n.ts";

const BURST_MS = 1700;
const RESOLVE_MS = 1100;

export function ChainDisplay({ chain, lang, nameOf, enabled }: { chain: ChainLinkView[]; lang: Lang; nameOf: (id?: string) => string; enabled: boolean }) {
  const T = dt(lang);
  const prev = useRef<ChainLinkView[]>(chain);
  const [burst, setBurst] = useState(false);
  const [leaving, setLeaving] = useState<ChainLinkView[] | null>(null);
  const key = chain.map((c) => c.uid).join(",");

  useEffect(() => {
    const before = prev.current;
    prev.current = chain;
    if (!enabled) return;
    if (chain.length >= 2 && chain.length > before.length) {
      setLeaving(null);
      setBurst(true);
      const t = setTimeout(() => setBurst(false), BURST_MS);
      return () => clearTimeout(t);
    }
    if (chain.length === 0 && before.length >= 2) {
      setBurst(false);
      setLeaving(before);
      const t = setTimeout(() => setLeaving(null), RESOLVE_MS);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  const shown = chain.length >= 2 ? chain : leaving;
  if (!shown) return null;
  const img = (c: ChainLinkView) => {
    const a = artId(c.cardId);
    return a ? cardImage(a) : "";
  };

  return (
    <>
      {burst && chain.length >= 2 && (
        <div className="chain-burst" aria-hidden="true">
          <ChainLinks n={chain.length} />
          {chain.map((c, i) => (
            <div key={c.uid + i} className={`chain-card ${i === chain.length - 1 ? "is-new" : ""}`} style={slot(i, chain.length)}>
              {img(c) ? <img src={img(c)} alt="" /> : <span className="chain-plain">{cardName(c.cardId, lang)}</span>}
              <span className="chain-num">{i + 1}</span>
            </div>
          ))}
        </div>
      )}
      <div className={`chain-strip ${chain.length === 0 ? "is-resolving" : ""}`} aria-label={T.chainLink}>
        <span className="chain-strip-title">⛓ {T.chainLink}</span>
        {[...shown].reverse().map((c) => {
          const i = shown.indexOf(c);
          return (
            <div
              key={c.uid + i}
              className="chain-strip-item"
              title={`${i + 1}. ${cardName(c.cardId, lang)} (${nameOf(c.controller)})`}
              style={chain.length === 0 ? { animationDelay: `${(shown.length - 1 - i) * 220}ms` } : undefined}
            >
              {img(c) ? <img src={img(c)} alt="" /> : <span className="chain-plain">{cardName(c.cardId, lang)}</span>}
              <span className="chain-num small">{i + 1}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Vị trí lá thứ i trong n lá (%, xếp chéo như Master Duel). */
function slot(i: number, n: number): CSSProperties {
  const spread = Math.min(22, 70 / Math.max(1, n - 1));
  const x = 50 + (i - (n - 1) / 2) * spread;
  const y = 50 + (i % 2 === 0 ? -8 : 8);
  const rot = i % 2 === 0 ? -7 : 6;
  return { left: `${x}%`, top: `${y}%`, transform: `translate(-50%, -50%) rotate(${rot}deg)`, zIndex: i + 1 };
}

/** Dây xích nối các lá trong chuỗi. */
function ChainLinks({ n }: { n: number }) {
  const pts = Array.from({ length: n }, (_, i) => {
    const s = slot(i, n);
    return { x: parseFloat(String(s.left)), y: parseFloat(String(s.top)) };
  });
  return (
    <svg className="chain-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
      {pts.slice(1).map((p, i) => (
        <g key={i}>
          <line x1={pts[i].x} y1={pts[i].y} x2={p.x} y2={p.y} className="chain-line-outer" />
          <line x1={pts[i].x} y1={pts[i].y} x2={p.x} y2={p.y} className="chain-line-inner" />
        </g>
      ))}
    </svg>
  );
}
