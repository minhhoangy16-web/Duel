// Màn hình bàn đấu: đối thủ phía trên, sân của bạn phía dưới, chi tiết và nhật ký bên phải.
import { useMemo, useState } from "react";
import type { Room } from "@colyseus/sdk";
import { CARD_BY_ID, ClientMsg, type CardView, type DuelPlayerView, type DuelView, type Phase, type PromptOption } from "@duel/shared";
import type { Lang } from "../i18n.ts";
import { Countdown } from "../Draft.tsx";
import { cardDetail, cardName, dt, logText, reasonText } from "./text.ts";
import "./board.css";

const PHASES: Phase[] = ["draw", "standby", "main1", "battle", "main2", "end"];

const ATTR_COLOR: Record<string, string> = {
  fire: "#e5734a",
  water: "#4aa3e5",
  wind: "#3fbf96",
  earth: "#c9a04a",
  light: "#b58cf0",
  dark: "#8a8ca6",
};

/** Màu viền của lá: theo thuộc tính (quái) hoặc loại (Spell/Trap). */
function cardColor(v: CardView | null | undefined): string {
  if (!v) return "#33364a";
  if (v.token) return ATTR_COLOR[v.token.attribute];
  const c = v.cardId ? CARD_BY_ID.get(v.cardId) : undefined;
  if (!c) return "#44486a";
  if (c.type === "spell") return "#3fb68b";
  if (c.type === "trap") return "#d6669a";
  return ATTR_COLOR[c.attribute];
}

export function Board({ view, room, lang, me }: { view: DuelView; room: Room; lang: Lang; me: string }) {
  const T = dt(lang);
  const [selected, setSelected] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  // Đang xem Mộ / Trục xuất của ai.
  const [pile, setPile] = useState<{ owner: string; kind: "gy" | "banished" } | null>(null);

  const players = view.players;
  const self = players.find((p) => p.id === me);
  const nameOf = (id?: string) => (id === me ? T.you : (players.find((p) => p.id === id)?.nickname ?? "?"));

  // Mọi lá đang thấy được, tra theo uid.
  const byUid = useMemo(() => {
    const m = new Map<string, CardView>();
    for (const p of players) {
      for (const c of [...(p.hand ?? []), ...(p.extra ?? []), ...p.gy, ...p.banished]) m.set(c.uid, c);
      for (const c of [...p.monsters, ...p.spellTraps]) if (c) m.set(c.uid, c);
    }
    return m;
  }, [players]);

  const prompt = view.prompt;
  const mine = prompt?.player === me && !!prompt.options;
  const options = mine ? prompt!.options! : [];
  const key = prompt?.reason.key;
  const promptId = prompt ? `${prompt.player}:${prompt.reason.key}:${prompt.deadline}:${options.map((o) => o.id).join(",")}` : "";
  const [lastPrompt, setLastPrompt] = useState(promptId);
  if (lastPrompt !== promptId) {
    setLastPrompt(promptId);
    setPicked([]);
  }

  const send = (ids: string[]) => {
    room.send(ClientMsg.Answer, ids);
    setPicked([]);
  };

  // Các câu hỏi chọn lá trên sân thì bấm thẳng vào lá; còn lại hiện danh sách.
  const boardPick = mine && (key === "attackTarget" || key === "target" || key === "tribute" || key === "equipTarget");
  const optionFor = (uid: string) => options.filter((o) => o.uid === uid);
  const isTarget = (uid: string) => boardPick && options.some((o) => o.uid === uid && (o.act === "card"));

  function clickCard(uid: string) {
    if (isTarget(uid)) {
      const o = options.find((x) => x.uid === uid)!;
      if (prompt!.max <= 1) return send([o.id]);
      setPicked((cur) => (cur.includes(o.id) ? cur.filter((x) => x !== o.id) : cur.length < prompt!.max ? [...cur, o.id] : cur));
      return;
    }
    setSelected(uid);
  }

  const selView = selected ? byUid.get(selected) : undefined;
  const detail = selView ? cardDetail(selView, lang) : null;
  const selActions = selected && mine && (key === "main" || key === "battle") ? optionFor(selected) : [];
  const globalActions = mine && (key === "main" || key === "battle") ? options.filter((o) => !o.uid) : [];

  // Thứ tự đối thủ: bên trái (ghế kế tiếp), đối diện, bên phải.
  const opponents = useMemo(() => {
    if (!self) return players;
    const others = players.filter((p) => p.id !== me);
    return others.sort((a, b) => ((a.seat - self.seat + 4) % 4) - ((b.seat - self.seat + 4) % 4));
  }, [players, self, me]);

  const label = (p: DuelPlayerView) => {
    if (!self) return "";
    if (self.opposite === p.id) return T.opposite;
    const alive = opponents.filter((o) => !o.eliminated);
    const idx = alive.indexOf(p);
    return idx === 0 ? T.left : T.right;
  };

  const winnerName = view.winner ? (view.winner === me ? null : nameOf(view.winner)) : null;

  return (
    <div className="board">
      <div className="board-bar">
        <nav className="phases" aria-label="Phase">
          {PHASES.map((ph) => (
            <span key={ph} className={`phase ${view.phase === ph ? "on" : ""}`}>
              {T.phases[ph]}
            </span>
          ))}
        </nav>
        <span className="muted">
          {T.turnOf} <strong className="gold">{nameOf(view.turnPlayer)}</strong>
        </span>
        <Countdown deadline={view.turnDeadline} lang={lang} />
      </div>

      <div className="board-main">
        <main className="board-left">
          <section className="opponents" aria-label="Opponents">
            {opponents.map((p) => (
              <OpponentPanel
                key={p.id}
                p={p}
                lang={lang}
                label={label(p)}
                isTurn={view.turnPlayer === p.id}
                onCard={clickCard}
                isTarget={isTarget}
                picked={picked}
                attack={view.attack}
                onPile={(kind) => setPile({ owner: p.id, kind })}
              />
            ))}
          </section>

          {self && (
            <section className={`my-field ${view.turnPlayer === me ? "turn" : ""}`} aria-label={T.yourField}>
              <div className="my-head">
                <strong>{T.yourField}</strong>
                <LpBar lp={self.lp} />
                <span className="lp-big">{self.lp} LP</span>
                <span className="grow" />
                <span className="muted small">
                  {T.hand} {(self.hand ?? []).length}
                </span>
              </div>
              {/* Như sân thật: ô quái ở trên, ô Spell/Trap ngay dưới; Extra/Deck bên trái, Mộ/Trục xuất bên phải. */}
              <div className="zones">
                <div className="pile-col">
                  <Pile label={T.extra} count={self.extraCount} lang={lang} />
                  <Pile label={T.deck} count={self.deckCount} lang={lang} />
                </div>
                <div className="zone-grid">
                  <span className="zone-label">{T.monsters}</span>
                  <div className="zone-row">
                    {self.monsters.map((c, i) => (
                      <FieldCard key={c?.uid ?? `m${i}`} v={c} lang={lang} big onClick={c ? () => clickCard(c.uid) : undefined}
                        state={c ? stateOf(c.uid, selected, isTarget, picked, options, view.attack) : ""} />
                    ))}
                  </div>
                  <span className="zone-label">{T.spellTraps}</span>
                  <div className="zone-row">
                    {self.spellTraps.map((c, i) => (
                      <FieldCard key={c?.uid ?? `s${i}`} v={c} lang={lang} big st onClick={c ? () => clickCard(c.uid) : undefined}
                        state={c ? stateOf(c.uid, selected, isTarget, picked, options, view.attack) : ""} />
                    ))}
                  </div>
                </div>
                <div className="pile-col">
                  <Pile label={T.gy} count={self.gy.length} top={self.gy.at(-1)} lang={lang} onClick={() => setPile({ owner: self.id, kind: "gy" })} />
                  <Pile label={T.banished} count={self.banished.length} top={self.banished.at(-1)} lang={lang} onClick={() => setPile({ owner: self.id, kind: "banished" })} />
                </div>
              </div>

              <div className="hand-area">
                <span className="zone-label">{T.yourHand}</span>
                <div className="hand-row">
                  <div className="hand">
                    {(self.hand ?? []).map((c) => (
                      <HandCard key={c.uid} v={c} lang={lang} selected={selected === c.uid} usable={optionFor(c.uid).length > 0} onClick={() => clickCard(c.uid)} />
                    ))}
                  </div>
                  <div className="actions-col">
                    {selActions.map((o) => (
                      <button key={o.id} type="button" className={o.act === "summon" || o.act === "activate" || o.act === "attack" ? "primary" : "ghost"} onClick={() => send([o.id])}>
                        {T.act[o.act]}
                      </button>
                    ))}
                    {globalActions.map((o) => (
                      <button key={o.id} type="button" className="ghost" onClick={() => send([o.id])}>
                        {T.act[o.act]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}
        </main>

        <aside className="board-side">
          <div className="detail">
            {detail ? (
              <>
                <div className="detail-art" style={{ borderColor: cardColor(selView) }} />
                <strong className="detail-name">{detail.name}</strong>
                <span className="muted small">{detail.meta}</span>
                {detail.stat && <span className="detail-stat">{detail.stat}</span>}
                {detail.lines.map((l, i) => (
                  <p key={i} className="detail-text">
                    {l}
                  </p>
                ))}
                {selView?.equippedTo && (
                  <span className="muted small">
                    {T.equippedTo} {cardName(byUid.get(selView.equippedTo)?.cardId, lang, byUid.get(selView.equippedTo)?.token)}
                  </span>
                )}
              </>
            ) : (
              <span className="muted small">{T.pickCard}</span>
            )}
          </div>

          <PromptBox view={view} me={me} lang={lang} byUid={byUid} picked={picked} setPicked={setPicked} send={send} nameOf={nameOf} boardPick={!!boardPick} />

          <div className="log">
            <span className="zone-label">{T.log}</span>
            <ol className="log-list">
              {[...view.log].reverse().map((e) => (
                <li key={e.n}>{logText(e, lang, nameOf)}</li>
              ))}
            </ol>
          </div>
        </aside>
      </div>

      {pile && (() => {
        const owner = players.find((p) => p.id === pile.owner);
        const cards = owner ? [...owner[pile.kind]].reverse() : [];
        return (
          <div className="overlay" role="dialog" aria-modal="true" aria-label={T[pile.kind]} onClick={() => setPile(null)}>
            <div className="card pile-view" onClick={(e) => e.stopPropagation()}>
              <div className="pile-head">
                <strong>
                  {T[pile.kind]} {T.pileOf} {nameOf(pile.owner)} ({cards.length})
                </strong>
                <button type="button" className="ghost" onClick={() => setPile(null)}>
                  {T.close}
                </button>
              </div>
              <div className="pile-list">
                {cards.length === 0 && <span className="muted small">{T.empty}</span>}
                {cards.map((c) => (
                  <HandCard key={c.uid} v={c} lang={lang} selected={selected === c.uid} usable={false} onClick={() => { setSelected(c.uid); setPile(null); }} />
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {view.over && (
        <div className="overlay" role="dialog" aria-modal="true">
          <div className="card over-card">
            <h2>{view.draw ? T.drawGame : view.winner === me ? T.youWin : `${winnerName} ${T.winner}`}</h2>
          </div>
        </div>
      )}
    </div>
  );
}

function stateOf(
  uid: string,
  selected: string | null,
  isTarget: (uid: string) => boolean,
  picked: string[],
  options: PromptOption[],
  attack: DuelView["attack"],
): string {
  const s: string[] = [];
  if (selected === uid) s.push("selected");
  if (isTarget(uid)) s.push("target");
  if (options.some((o) => o.uid === uid && picked.includes(o.id))) s.push("picked");
  if (options.some((o) => o.uid === uid && o.act !== "card")) s.push("usable");
  if (attack?.attacker === uid) s.push("attacking");
  if (attack?.target === uid) s.push("attacked");
  return s.join(" ");
}

function LpBar({ lp }: { lp: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(lp / 80)));
  return (
    <div className="lp-bar">
      <div style={{ width: `${pct}%`, background: lp < 4000 ? "#e5734a" : "#4ac98a" }} />
    </div>
  );
}

function FieldCard({ v, lang, big, st, onClick, state }: { v: CardView | null; lang: Lang; big?: boolean; st?: boolean; onClick?: () => void; state: string }) {
  const T = dt(lang);
  const cls = `fcard ${big ? "big" : "mini"} ${st ? "st" : ""} ${state}`;
  if (!v) return <div className={`${cls} slot`} aria-label={T.empty} />;
  const known = v.cardId || v.token;
  const def = v.position === "def";
  return (
    <button type="button" className={`${cls} ${v.faceUp ? "up" : "down"} ${def ? "def" : ""}`} style={{ borderColor: cardColor(v) }} onClick={onClick}>
      {v.faceUp || known ? (
        <>
          {big && !st && <span className="fart" style={{ background: `${cardColor(v)}33`, color: cardColor(v) }}>{cardName(v.cardId, lang, v.token).slice(0, 1)}</span>}
          <span className="fname">{cardName(v.cardId, lang, v.token)}</span>
          {v.atk != null && (
            <span className="fstat">
              {v.atk}/{v.def}
            </span>
          )}
          {!v.faceUp && <span className="fdown">{T.faceDown}</span>}
          {def && v.faceUp && <span className="fdef">{T.defense}</span>}
        </>
      ) : (
        <span className="fdown">{T.faceDown}</span>
      )}
    </button>
  );
}

/** Một chồng bài (Deck, Extra, Mộ, Trục xuất): tên, số lá, lá trên cùng. */
function Pile({ label, count, top, lang, onClick }: { label: string; count: number; top?: CardView; lang: Lang; onClick?: () => void }) {
  const body = (
    <>
      <span className="pile-label">{label}</span>
      <span className="pile-count">{count}</span>
      {top && <span className="pile-top">{cardName(top.cardId, lang, top.token)}</span>}
    </>
  );
  if (!onClick) return <div className="pile">{body}</div>;
  return (
    <button type="button" className="pile" style={top ? { borderColor: cardColor(top) } : undefined} onClick={onClick}>
      {body}
    </button>
  );
}

function HandCard({ v, lang, selected, usable, onClick }: { v: CardView; lang: Lang; selected: boolean; usable: boolean; onClick: () => void }) {
  const c = v.cardId ? CARD_BY_ID.get(v.cardId) : undefined;
  const stat = c && (c.type === "monster" || c.type === "fusion") ? `★${c.level} · ${c.atk}/${c.def}` : c ? (c.type === "spell" ? "Spell" : "Trap") : "";
  return (
    <button type="button" className={`hcard ${selected ? "selected" : ""} ${usable ? "usable" : ""}`} style={{ borderColor: selected ? undefined : cardColor(v) }} onClick={onClick}>
      <span className="hart" style={{ background: `${cardColor(v)}33` }} />
      <span className="fname">{cardName(v.cardId, lang)}</span>
      <span className="fstat">{stat}</span>
    </button>
  );
}

function OpponentPanel({
  p,
  lang,
  label,
  isTurn,
  onCard,
  isTarget,
  picked,
  attack,
  onPile,
}: {
  p: DuelPlayerView;
  lang: Lang;
  label: string;
  isTurn: boolean;
  onCard: (uid: string) => void;
  isTarget: (uid: string) => boolean;
  picked: string[];
  attack: DuelView["attack"];
  onPile: (kind: "gy" | "banished") => void;
}) {
  const T = dt(lang);
  const st = (uid: string) => {
    const s: string[] = [];
    if (isTarget(uid)) s.push("target");
    if (picked.some((id) => id.endsWith(uid))) s.push("picked");
    if (attack?.attacker === uid) s.push("attacking");
    if (attack?.target === uid) s.push("attacked");
    return s.join(" ");
  };
  return (
    <div className={`opp card ${label === T.opposite ? "front" : ""} ${isTurn ? "turn" : ""} ${p.eliminated ? "out" : ""} ${attack?.player === p.id && !attack.target ? "attacked" : ""}`}>
      <div className="opp-head">
        <span className="avatar">{p.nickname.slice(0, 1).toUpperCase()}</span>
        <div className="opp-names">
          <span className="name">
            {p.nickname} <span className={`seat-tag ${label === T.opposite ? "gold" : ""}`}>{label}</span>
            {!p.connected && <span className="seat-tag warn"> {T.offline}</span>}
          </span>
          <span className="muted small">
            {T.hand} {p.handCount} · {T.deck} {p.deckCount} · {T.extra} {p.extraCount}
          </span>
        </div>
        <span className="lp-mid">{p.eliminated ? T.eliminated : p.lp}</span>
      </div>
      <LpBar lp={p.lp} />
      <div className="zone-row">
        {p.monsters.map((c, i) => (
          <FieldCard key={c?.uid ?? `m${i}`} v={c} lang={lang} onClick={c ? () => onCard(c.uid) : undefined} state={c ? st(c.uid) : ""} />
        ))}
      </div>
      <div className="zone-row">
        {p.spellTraps.map((c, i) => (
          <FieldCard key={c?.uid ?? `s${i}`} v={c} lang={lang} st onClick={c ? () => onCard(c.uid) : undefined} state={c ? st(c.uid) : ""} />
        ))}
      </div>
      <div className="opp-piles">
        <button type="button" className="chip" onClick={() => onPile("gy")}>
          {T.gy} {p.gy.length}
        </button>
        <button type="button" className="chip" onClick={() => onPile("banished")}>
          {T.banished} {p.banished.length}
        </button>
      </div>
    </div>
  );
}

/** Ô câu hỏi: hiện việc cần làm, hoặc đang chờ ai. */
function PromptBox({
  view,
  me,
  lang,
  byUid,
  picked,
  setPicked,
  send,
  nameOf,
  boardPick,
}: {
  view: DuelView;
  me: string;
  lang: Lang;
  byUid: Map<string, CardView>;
  picked: string[];
  setPicked: (f: (cur: string[]) => string[]) => void;
  send: (ids: string[]) => void;
  nameOf: (id?: string) => string;
  boardPick: boolean;
}) {
  const T = dt(lang);
  const prompt = view.prompt;
  if (!prompt || view.over) return null;
  const mine = prompt.player === me && !!prompt.options;
  const key = prompt.reason.key;

  if (!mine) {
    const what = T.waitReason[key] ?? T.waitOther;
    return (
      <div className="prompt wait">
        {T.waiting} <strong>{nameOf(prompt.player)}</strong> {what}
        {key !== "main" && key !== "battle" && <Countdown deadline={prompt.deadline} lang={lang} />}
      </div>
    );
  }

  const options = prompt.options!;
  const text = reasonText(prompt.reason, lang);
  const optLabel = (o: PromptOption): string => {
    if (o.act === "player") return nameOf(o.player);
    if (o.act === "direct") return `${T.act.direct}: ${nameOf(o.player)}`;
    if (o.act === "card" || o.act === "activate") {
      const v = o.uid ? byUid.get(o.uid) : undefined;
      return cardName(o.cardId ?? v?.cardId, lang, v?.token);
    }
    return T.act[o.act] ?? o.act;
  };

  const simple = key === "main" || key === "battle";
  if (simple) {
    return (
      <div className="prompt mine">
        <span>{text}</span>
      </div>
    );
  }

  const multi = prompt.max > 1 || prompt.min > 1;
  const listed = boardPick ? options.filter((o) => o.act !== "card") : options;
  return (
    <div className="prompt mine">
      <span>{text}</span>
      {key !== "attackTarget" && <Countdown deadline={prompt.deadline} lang={lang} />}
      <div className="prompt-opts">
        {listed.map((o) =>
          multi && o.act === "card" ? (
            <button
              key={o.id}
              type="button"
              className={`ghost ${picked.includes(o.id) ? "on" : ""}`}
              aria-pressed={picked.includes(o.id)}
              onClick={() => setPicked((cur) => (cur.includes(o.id) ? cur.filter((x) => x !== o.id) : cur.length < prompt.max ? [...cur, o.id] : cur))}
            >
              {optLabel(o)}
            </button>
          ) : (
            <button key={o.id} type="button" className={o.act === "pass" || o.act === "no" ? "ghost" : "primary"} onClick={() => send([o.id])}>
              {optLabel(o)}
            </button>
          ),
        )}
      </div>
      {multi && (
        <button type="button" className="primary" disabled={picked.length < prompt.min || picked.length > prompt.max} onClick={() => send(picked)}>
          {T.confirm} ({picked.length}/{prompt.max})
        </button>
      )}
    </div>
  );
}
