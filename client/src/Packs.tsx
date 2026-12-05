// Màn mở pack đầu draft: chọn X pack trong Y pack, rồi xem hiệu ứng xé pack.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Room } from "@colyseus/sdk";
import { ClientMsg, isHotCard, type DraftView, type Game, type OpenedPack, type PackOffer } from "@duel/shared";
import { t, type Lang } from "./i18n.ts";
import { CardPic, cardBack, cardImage } from "./cards.tsx";
import { CardZoom } from "./CardZoom.tsx";
import { Countdown } from "./Draft.tsx";
import "./packs.css";

/** Đổi số này khi thay ảnh bao pack trong client/public/packs. */
const PACK_ART_VERSION = 1;
/** Ảnh bao pack theo game (client/public/packs/<game>-<số>.webp). Honkai Impact 3 chưa có ảnh nên dùng ảnh "Hành Trình Sao". */
const PACK_ART: Record<Game | "star", number> = { genshin: 5, hsr: 3, zzz: 5, hi3: 0, star: 1 };
const PACK_SUB: Record<Lang, Record<Game | "star", string>> = {
  vi: { genshin: "TEYVAT", hsr: "TÀU ASTRAL", zzz: "NEW ERIDU", hi3: "HONKAI IMPACT", star: "HÀNH TRÌNH SAO" },
  en: { genshin: "TEYVAT", hsr: "ASTRAL EXPRESS", zzz: "NEW ERIDU", hi3: "HONKAI IMPACT", star: "STAR JOURNEY" },
};

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Ảnh bao pack: chọn theo game của pack, cùng một pack thì luôn cùng ảnh. */
function packArt(p: PackOffer): { src: string; sub: Game | "star" } {
  const game: Game | "star" = p.game && PACK_ART[p.game] > 0 ? p.game : "star";
  const n = PACK_ART[game];
  return { src: `/packs/${game}-${hash(p.id) % n}.webp?v=${PACK_ART_VERSION}`, sub: p.game ?? "star" };
}

/** Một bao pack: art ở trên, chữ HOYO DUEL ở dưới, viền vàng / cầu vồng nếu có lá xịn. */
export function PackArt({ pack, lang, className = "" }: { pack: PackOffer; lang: Lang; className?: string }) {
  const art = packArt(pack);
  return (
    <div className={`pack tier-${pack.tier} ${className}`}>
      <div className="pack-body">
        <div className="pack-art" style={{ backgroundImage: `url(${art.src})` }} />
        <div className="pack-frame" />
        <div className="pack-brand">
          <span className="pack-title">HOYO DUEL</span>
          <span className="pack-sub">{PACK_SUB[lang][art.sub]}</span>
        </div>
        <div className="pack-crimp top" />
        <div className="pack-crimp bottom" />
        <div className="pack-shine" />
      </div>
    </div>
  );
}

function fxEnabled(): boolean {
  try {
    return localStorage.getItem("duel.fx") !== "off";
  } catch {
    return true;
  }
}

/** Màn mở pack (thay cho màn draft khi draft chưa bắt đầu). */
export function PackPhase({ view, room, lang }: { view: DraftView; room: Room; lang: Lang }) {
  const p = view.packs!;
  if (!p.chosen) return <PackSelect view={view} room={room} lang={lang} />;
  if (!p.done && p.opened) return <PackOpening packs={p.opened} lang={lang} onDone={() => room.send(ClientMsg.PacksOpened)} />;
  return (
    <div className="pack-stage">
      <PlayersStatus view={view} lang={lang} />
      <p className="pack-wait">{t(lang, "packsWaitAll")}</p>
    </div>
  );
}

function PlayersStatus({ view, lang }: { view: DraftView; lang: Lang }) {
  const label = { choosing: "packsStatusChoosing", opening: "packsStatusOpening", ready: "packsStatusReady" } as const;
  return (
    <ul className="pack-players">
      {view.players.map((pl) => (
        <li key={pl.id} className={`chip ${pl.packs === "ready" ? "" : "active"}`}>
          <span>{pl.nickname}</span>
          <span className="muted">{pl.packs ? t(lang, label[pl.packs]) : ""}</span>
        </li>
      ))}
      <li className="pack-timer">
        <Countdown deadline={view.deadline} lang={lang} />
      </li>
    </ul>
  );
}

/** Chọn X pack trong Y pack. */
function PackSelect({ view, room, lang }: { view: DraftView; room: Room; lang: Lang }) {
  const p = view.packs!;
  const [chosen, setChosen] = useState<string[]>([]);
  const toggle = (id: string) =>
    setChosen((cur) => (cur.includes(id) ? cur.filter((c) => c !== id) : cur.length < p.take ? [...cur, id] : cur));
  function random() {
    const rest = p.offers.map((o) => o.id).filter((id) => !chosen.includes(id));
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    setChosen([...chosen, ...rest.slice(0, p.take - chosen.length)]);
  }
  const perRow = Math.ceil(p.offers.length / 2);
  return (
    <div className="pack-stage">
      <PlayersStatus view={view} lang={lang} />
      <h2 className="pack-heading">
        {t(lang, "packsTitle").replace("{x}", String(p.take)).replace("{y}", String(p.offers.length))}
      </h2>
      <p className="pack-hint">{t(lang, "packsHint")}</p>
      <div className="pack-grid" style={{ gridTemplateColumns: `repeat(${perRow}, auto)` }}>
        {p.offers.map((o) => (
          <button
            key={o.id}
            type="button"
            className={`pack-pick ${chosen.includes(o.id) ? "is-chosen" : ""}`}
            onClick={() => toggle(o.id)}
            aria-pressed={chosen.includes(o.id)}
          >
            <PackArt pack={o} lang={lang} />
            {chosen.includes(o.id) && <span className="pack-check">{chosen.indexOf(o.id) + 1}</span>}
          </button>
        ))}
      </div>
      <div className="pack-actions">
        <span className="pack-count">{t(lang, "packsChosen").replace("{n}", String(chosen.length)).replace("{x}", String(p.take))}</span>
        <button type="button" onClick={random} disabled={chosen.length >= p.take}>
          {t(lang, "packsRandom")}
        </button>
        <button type="button" className="primary pack-open-btn" disabled={chosen.length !== p.take} onClick={() => room.send(ClientMsg.ChoosePacks, chosen)}>
          {t(lang, "packsOpen")}
        </button>
      </div>
    </div>
  );
}

/**
 * Hiệu ứng xé pack, từng pack một:
 * enter (pack bay vào, phát sáng) → tear (xé mép trên) → out (5 lá trồi ra, úp) → flip (lật từng lá) → pack kế tiếp.
 * Bấm vào màn hình để tua nhanh, nút Bỏ qua để xem hết bài luôn.
 */
type Step = "enter" | "tear" | "out" | "flip";
const STEP_MS: Record<Step, number> = { enter: 700, tear: 550, out: 650, flip: 1500 };
const NEXT: Record<Step, Step | null> = { enter: "tear", tear: "out", out: "flip", flip: null };

function PackOpening({ packs, lang, onDone }: { packs: OpenedPack[]; lang: Lang; onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState<Step>("enter");
  const [summary, setSummary] = useState(() => !fxEnabled() || packs.length === 0);
  const [zoomId, setZoomId] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  function advance() {
    const next = NEXT[step];
    if (next) return setStep(next);
    if (index + 1 < packs.length) {
      setIndex(index + 1);
      setStep("enter");
    } else setSummary(true);
  }

  useEffect(() => {
    if (summary) return;
    // Pack có lá xịn thì dừng lâu hơn một chút ở bước lật bài.
    const extra = step === "flip" && packs[index].tier !== "normal" ? 500 : 0;
    timer.current = window.setTimeout(advance, STEP_MS[step] + extra);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, index, summary]);

  const all = useMemo(() => packs.flatMap((p) => p.cards), [packs]);

  if (summary) {
    return (
      <div className="pack-stage pack-summary">
        {zoomId && <CardZoom id={zoomId} lang={lang} onClose={() => setZoomId(null)} />}
        <h2 className="pack-heading">{t(lang, "packsResult").replace("{n}", String(all.length))}</h2>
        <div className="pack-summary-grid">
          {all.map((id) => (
            <div key={id} className={`pack-summary-card ${isHotCard(id) ? "is-hot" : ""}`}>
              <CardPic id={id} lang={lang} onZoom={setZoomId} />
            </div>
          ))}
        </div>
        <div className="pack-actions">
          <button type="button" className="primary pack-open-btn" onClick={onDone}>
            {t(lang, "packsContinue")}
          </button>
        </div>
      </div>
    );
  }

  const pack = packs[index];
  return (
    <div className="pack-stage pack-opening" onClick={advance} role="presentation">
      <div className="pack-opening-top">
        <span className="pack-count">{t(lang, "packOf").replace("{i}", String(index + 1)).replace("{n}", String(packs.length))}</span>
        <span className="muted small">{t(lang, "packsTapHint")}</span>
        <button
          type="button"
          className="pack-skip"
          onClick={(e) => {
            e.stopPropagation();
            setSummary(true);
          }}
        >
          {t(lang, "packsSkip")}
        </button>
      </div>
      <div className="pack-queue">
        {packs.map((p, i) => (
          <span key={p.id} className={`pack-dot tier-${p.tier} ${i < index ? "is-done" : i === index ? "is-now" : ""}`} />
        ))}
      </div>
      <div key={pack.id} className={`pack-scene step-${step} tier-${pack.tier}`}>
        <div className="pack-burst" />
        <div className="pack-tearing">
          <PackArt pack={pack} lang={lang} className="pack-piece piece-body" />
          <PackArt pack={pack} lang={lang} className="pack-piece piece-top" />
          <div className="pack-tear-line" />
        </div>
        <div className="pack-cards">
          {pack.cards.map((id, i) => (
            <div
              key={id}
              className={`pack-card ${isHotCard(id) ? "is-hot" : ""}`}
              style={{ ["--i" as string]: i, ["--n" as string]: pack.cards.length }}
            >
              <div className="pack-card-inner">
                <div className="pack-card-face back" style={{ backgroundImage: `url(${cardBack})` }} />
                <div className="pack-card-face front" style={{ backgroundImage: `url(${cardImage(id)})` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
