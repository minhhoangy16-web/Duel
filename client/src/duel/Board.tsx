// Màn hình bàn đấu (thiết kế của Gemini): đối thủ phía trên, sân của bạn ở giữa, bài trên tay phía dưới,
// cột bên phải: ảnh lá bài lớn + nút, ô câu hỏi, và khung có tab (Thông tin / Nhật ký / Chat / Cài đặt).
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Room } from "@colyseus/sdk";
import { CARD_BY_ID, CHAT_MAX_LENGTH, ClientMsg, type CardView, type DuelPlayerView, type ChatMessage, type DuelView, type LogEntry, type Phase, type PromptOption } from "@duel/shared";
import type { Lang } from "../i18n.ts";
import { Countdown } from "../Draft.tsx";
import { cardDetail, cardName, dt, logText, reasonText } from "./text.ts";
import { artId, cardArt, cardBack, cardImage } from "../cards.tsx";
import { CardZoom } from "../CardZoom.tsx";
import { useFx } from "./fx.ts";
import { ChainDisplay } from "./Chain.tsx";
import "./board.css";

const PHASES: Phase[] = ["draw", "standby", "main1", "battle", "main2", "end"];
const TARGET_KEYS = new Set(["attackTarget", "target", "tribute", "equipTarget"]);

/** Lớp màu viền của lá: theo thuộc tính (quái) hoặc loại (Spell/Trap). */
function colorClass(v: CardView): string {
  if (v.token) return `is-token attr-${v.token.attribute}`;
  const c = v.cardId ? CARD_BY_ID.get(v.cardId) : undefined;
  if (!c) return "";
  if (c.type === "spell") return "type-spell";
  if (c.type === "trap") return "type-trap";
  return `attr-${c.attribute}`;
}

/** Trạng thái của một lá trên bàn, để tô sáng. */
interface CardState {
  selected?: boolean;
  playable?: boolean;
  targetable?: boolean;
  targeted?: boolean;
  attacking?: boolean;
  attacked?: boolean;
}

export function Board({
  view,
  room,
  lang,
  me,
  controls,
  chat,
  onSwitchLang,
  onLeave,
}: {
  view: DuelView;
  room: Room;
  lang: Lang;
  me: string;
  controls?: ReactNode;
  chat: ChatMessage[];
  onSwitchLang: () => void;
  onLeave: () => void;
}) {
  const T = dt(lang);
  // Đóng bảng kết quả để xem lại bàn đấu.
  const [hideResult, setHideResult] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  // Đang xem Mộ / Trục xuất của ai.
  const [pile, setPile] = useState<{ owner: string; kind: "gy" | "banished" | "extra" } | null>(null);
  // Phóng to 1 lá (chuột phải trong khung chọn bài).
  const [zoomId, setZoomId] = useState<string | null>(null);
  // Thu nhỏ khung chọn bài để xem sân.
  const [pickHidden, setPickHidden] = useState(false);
  const [tab, setTab] = useState<SideTab>(() => (loadPref("duel.sideTab") as SideTab) ?? "info");
  const changeTab = (t: SideTab) => {
    setTab(t);
    savePref("duel.sideTab", t);
  };
  // Tắt "hỏi phản ứng" thì tự bấm Bỏ qua (giống Chain OFF).
  const [askReact, setAskReact] = useState(() => loadPref("duel.askReact") !== "off");
  const toggleReact = () => {
    setAskReact(!askReact);
    savePref("duel.askReact", askReact ? "off" : "on");
  };
  // Hiệu ứng hình (animation): bật mặc định, tắt được trong Cài đặt.
  const [fxOn, setFxOn] = useState(() => loadPref("duel.fx") !== "off");
  const toggleFx = () => {
    setFxOn(!fxOn);
    savePref("duel.fx", fxOn ? "off" : "on");
  };
  const rootRef = useRef<HTMLDivElement>(null);
  // Thu nhỏ ô câu hỏi ở giữa màn hình.
  const [promptMin, setPromptMin] = useState(false);
  const [sureSurrender, setSureSurrender] = useState(false);
  // Số tin chat chưa đọc (khi không mở tab Chat).
  const [seenChat, setSeenChat] = useState(chat.length);
  if (tab === "chat" && seenChat !== chat.length) setSeenChat(chat.length);
  const unread = Math.max(0, chat.length - seenChat);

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
  // Quái đang được trang bị.
  const equipped = useMemo(() => {
    const s = new Set<string>();
    for (const p of players) for (const c of p.spellTraps) if (c?.equippedTo) s.add(c.equippedTo);
    return s;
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
    setPickHidden(false);
    setPromptMin(false);
  }

  const send = (ids: string[]) => {
    room.send(ClientMsg.Answer, ids);
    setPicked([]);
  };

  const passId = mine && key === "respond" ? options.find((o) => o.act === "pass")?.id : undefined;
  useEffect(() => {
    if (!askReact && passId) room.send(ClientMsg.Answer, [passId]);
  }, [askReact, passId, promptId, room]);

  useEffect(() => {
    if (!sureSurrender) return;
    const t = setTimeout(() => setSureSurrender(false), 3000);
    return () => clearTimeout(t);
  }, [sureSurrender]);
  const surrender = () => {
    if (!sureSurrender) return setSureSurrender(true);
    setSureSurrender(false);
    room.send(ClientMsg.Surrender);
  };
  const canSurrender = !!self && !self.eliminated && !view.over;

  // Các câu hỏi chọn lá trên sân thì bấm thẳng vào lá; còn lại hiện danh sách.
  const boardPick = mine && !!key && TARGET_KEYS.has(key);
  const optionFor = (uid: string) => options.filter((o) => o.uid === uid);
  const isTarget = (uid: string) => boardPick && options.some((o) => o.uid === uid && o.act === "card");
  // Câu hỏi chọn lá không nằm trên sân (tìm trong Deck, Mộ, trên tay...): hiện khung có hình lá bài.
  const pickCards =
    mine && !boardPick && key !== "main" && key !== "battle" && key !== "respond"
      ? options.filter((o) => o.act === "card" && !!(o.cardId ?? (o.uid && byUid.get(o.uid)?.cardId)))
      : [];
  const showPicker = pickCards.length > 0 && !pickHidden;

  function clickCard(uid: string) {
    if (isTarget(uid)) {
      const o = options.find((x) => x.uid === uid)!;
      if (prompt!.max <= 1) return send([o.id]);
      setPicked((cur) => (cur.includes(o.id) ? cur.filter((x) => x !== o.id) : cur.length < prompt!.max ? [...cur, o.id] : cur));
      return;
    }
    setSelected(uid);
  }

  const stateOf = (uid: string): CardState => ({
    selected: selected === uid,
    playable: options.some((o) => o.uid === uid && o.act !== "card"),
    targetable: isTarget(uid),
    targeted: options.some((o) => o.uid === uid && picked.includes(o.id)),
    attacking: view.attack?.attacker === uid,
    attacked: view.attack?.target === uid,
  });

  const selView = selected ? byUid.get(selected) : undefined;
  const detail = selView ? cardDetail(selView, lang) : null;
  const turnActions = mine && (key === "main" || key === "battle");
  const selActions = selected && turnActions ? optionFor(selected) : [];
  const globalActions = turnActions ? options.filter((o) => !o.uid) : [];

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
    return alive.indexOf(p) === 0 ? T.left : T.right;
  };

  // 2 người: đối thủ duy nhất ở giữa; 3 người: 2 cột; 4 người: trái, đối diện, phải.
  const oppSlots: (DuelPlayerView | null)[] = opponents.length === 1 ? [null, opponents[0], null] : opponents;
  const oppClass = opponents.length === 1 ? "is-2p" : opponents.length === 2 ? "is-3p" : "";

  useFx({ view, me, lang, enabled: fxOn, rootRef, nameOf });
  // Câu hỏi giữa chừng (phản ứng, chọn mục tiêu, có/không...) hiện ở giữa màn hình; nút của lượt vẫn ở cột phải.
  const centerPrompt = !!prompt && !view.over && key !== "main" && key !== "battle";

  const promptBox = (
    <PromptBox
      view={view}
      me={me}
      lang={lang}
      byUid={byUid}
      picked={picked}
      setPicked={setPicked}
      send={send}
      nameOf={nameOf}
      boardPick={boardPick}
      selActions={selActions}
      globalActions={globalActions}
      pickerHidden={pickCards.length > 0 && pickHidden}
      onShowPicker={() => setPickHidden(false)}
    />
  );

  const seatProps = { lang, byUid, equipped, stateOf, onCard: clickCard, onPile: (owner: string, kind: "gy" | "banished") => setPile({ owner, kind }) };
  const myTurn = view.turnPlayer === me;

  return (
    <div className="hd" ref={rootRef}>
      <header className="hd-topbar">
        <div className="hd-topbar-left">
          <span className="brand-badge">✦ Duel</span>
          <span className={`turn-indicator ${myTurn ? "is-mine" : ""}`}>
            <span className="turn-dot" />
            {T.turnOf} {nameOf(view.turnPlayer)} · {T.turnNo} {view.turn}
          </span>
        </div>
        <nav className="phase-track" aria-label="Phase">
          {PHASES.map((ph) => (
            <span key={ph} className={`phase-step ${view.phase === ph ? "is-active" : ""}`}>
              {T.phases[ph]}
            </span>
          ))}
        </nav>
        <div className="hd-topbar-right">
          {view.turnDeadline != null && (
            <span className="turn-timer">
              ⏱ <Countdown deadline={view.turnDeadline} lang={lang} />
            </span>
          )}
          {controls}
        </div>
      </header>

      <main className="arena-layout">
        <section className="playmat-column">
          <div className={`opponents-row ${oppClass}`}>
            {oppSlots.map((p, i) =>
              p ? (
                <OpponentSeat
                  key={p.id}
                  p={p}
                  label={label(p)}
                  isOpposite={self?.opposite === p.id}
                  isTurn={view.turnPlayer === p.id}
                  directAttacked={view.attack?.player === p.id && !view.attack.target}
                  {...seatProps}
                />
              ) : (
                <div key={`gap${i}`} />
              ),
            )}
          </div>

          {self && (
            <section className={`player-board ${myTurn ? "is-active-turn" : ""}`} aria-label={T.yourField} data-seat={self.id}>
              <div className="player-hud">
                <div className="player-identity">
                  <span className="seat-avatar is-me">{self.nickname.slice(0, 1).toUpperCase()}</span>
                  <span className="seat-name big">
                    {self.nickname} ({T.you})
                  </span>
                  {myTurn && <span className="seat-tag tag-turn">{T.turnTag}</span>}
                </div>
                <div className="player-lp-box">
                  <span className="mini-counts">
                    {T.hand} <strong>{(self.hand ?? []).length}</strong>/6
                  </span>
                  <LpBar lp={self.lp} big />
                  <span className={`player-lp-value ${self.lp <= 2500 ? "is-low" : ""}`} data-lp={self.id}>
                    {self.lp} LP
                  </span>
                </div>
              </div>

              <div className="player-board-grid">
                {/* Bố cục kiểu sân đối xứng: trái = Trục xuất + Extra, phải = Mộ + Deck. */}
                <div className="side-piles-col is-left">
                  <PileButton title={T.banished} cards={self.banished} lang={lang} onClick={() => setPile({ owner: self.id, kind: "banished" })} />
                  <button type="button" className="zone-pile is-clickable" onClick={() => setPile({ owner: self.id, kind: "extra" })} title={T.viewExtra}>
                    <span className="zone-pile-title">{T.extra}</span>
                    <span className="zone-pile-count">{self.extraCount}</span>
                  </button>
                </div>

                <div className="center-zones">
                  <div className="zone-row">
                    {self.monsters.map((c, i) => (
                      <Slot key={c?.uid ?? `m${i}`} v={c} empty={T.monsters} {...seatProps} />
                    ))}
                  </div>
                  <div className="zone-row">
                    {self.spellTraps.map((c, i) => (
                      <Slot key={c?.uid ?? `s${i}`} v={c} empty={T.spellTraps} {...seatProps} />
                    ))}
                  </div>
                </div>

                <div className="side-piles-col is-right">
                  <PileButton title={T.gy} cards={self.gy} lang={lang} gyOf={self.id} onClick={() => setPile({ owner: self.id, kind: "gy" })} />
                  <div className="zone-pile is-deck" data-deck={self.id}>
                    {self.deckCount > 0 && <span className="zone-pile-back" style={{ backgroundImage: `url(${cardBack})` }} />}
                    <span className="zone-pile-title">{T.deck}</span>
                    <span className="zone-pile-count">{self.deckCount}</span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {self && (
            <section className="hand-tray" aria-label={T.yourHand}>
              {(self.hand ?? []).map((c) => (
                <GCard key={c.uid} v={c} lang={lang} state={{ selected: selected === c.uid, playable: optionFor(c.uid).length > 0 }} onClick={() => clickCard(c.uid)} />
              ))}
            </section>
          )}

          <ChainDisplay chain={view.chain} lang={lang} nameOf={nameOf} enabled={fxOn} />

          {centerPrompt && (
            <div className={`center-prompt ${promptMin ? "is-min" : ""} ${mine ? "is-mine" : "is-other"}`}>
              {promptMin ? (
                <button type="button" className="btn-action is-primary" onClick={() => setPromptMin(false)}>
                  {T.promptMax}
                </button>
              ) : (
                <>
                  {mine && (
                    <button type="button" className="center-prompt-min" onClick={() => setPromptMin(true)} title={T.promptMin}>
                      ▾
                    </button>
                  )}
                  {promptBox}
                </>
              )}
            </div>
          )}
        </section>

        <aside className="side-panel">
          <section className="card-showcase">
            <BigCard v={selView} detail={detail} lang={lang} />
            <div className="showcase-actions">
              {canSurrender && (
                <button type="button" className={`side-btn is-danger ${sureSurrender ? "is-armed" : ""}`} onClick={surrender}>
                  {sureSurrender ? T.surrenderSure : T.surrender}
                </button>
              )}
              <button type="button" className={`side-btn ${askReact ? "is-on" : ""}`} onClick={toggleReact} aria-pressed={askReact}>
                {askReact ? T.reactOn : T.reactOff}
              </button>
              <button type="button" className="side-btn" onClick={onSwitchLang}>
                {lang === "vi" ? "VI | en" : "vi | EN"}
              </button>
            </div>
          </section>

          {centerPrompt ? (
            <section className="panel-box prompt-box is-idle">
              <div className="panel-title">
                <span>{T.promptTitle}</span>
              </div>
            </section>
          ) : (
            promptBox
          )}

          <section className="panel-box side-tabs">
            <div className="tab-bar" role="tablist">
              {SIDE_TABS.map((t) => (
                <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab-btn ${tab === t ? "is-active" : ""}`} onClick={() => changeTab(t)}>
                  {T[TAB_LABEL[t]]}
                  {t === "chat" && unread > 0 && <span className="tab-badge">{unread}</span>}
                </button>
              ))}
            </div>
            <div className="tab-body" role="tabpanel">
              {tab === "info" &&
                (detail && selView ? (
                  <div className="info-tab">
                    <div className="detail-name">{detail.name}</div>
                    <div className="detail-badges">
                      {detail.meta.split(" · ").map((m) => (
                        <span key={m} className="meta-chip">
                          {m}
                        </span>
                      ))}
                    </div>
                    {detail.stat && <div className="detail-stats">{detail.stat}</div>}
                    {selView.equippedTo && (
                      <span className="mini-counts">
                        {T.equippedTo} {cardName(byUid.get(selView.equippedTo)?.cardId, lang, byUid.get(selView.equippedTo)?.token)}
                      </span>
                    )}
                    {detail.lines.length > 0 && (
                      <div className="detail-effect">
                        {detail.lines.map((l, i) => (
                          <p key={i}>{l}</p>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="detail-empty">{T.pickCard}</span>
                ))}
              {tab === "log" && (
                <ol className="log-list">
                  {[...view.log].reverse().map((e) => (
                    <li key={e.n} className={`log-item ${logClass(e)}`}>
                      {logText(e, lang, nameOf)}
                    </li>
                  ))}
                </ol>
              )}
              {tab === "chat" && <ChatTab chat={chat} me={me} lang={lang} room={room} />}
              {tab === "settings" && (
                <div className="settings-tab">
                  <div className="setting-row">
                    <span>{T.setLang}</span>
                    <button type="button" className="side-btn" onClick={onSwitchLang}>
                      {lang === "vi" ? "Tiếng Việt" : "English"}
                    </button>
                  </div>
                  <label className="setting-row">
                    <span>{T.setReact}</span>
                    <input type="checkbox" checked={askReact} onChange={toggleReact} />
                  </label>
                  <p className="setting-hint">{T.setReactHint}</p>
                  <label className="setting-row">
                    <span>{T.setFx}</span>
                    <input type="checkbox" checked={fxOn} onChange={toggleFx} />
                  </label>
                  <p className="setting-hint">{T.setFxHint}</p>
                </div>
              )}
            </div>
          </section>
        </aside>
      </main>

      {pile &&
        (() => {
          const owner = players.find((p) => p.id === pile.owner);
          const cards = owner ? [...(owner[pile.kind] ?? [])].reverse() : [];
          return (
            <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={T[pile.kind]} onClick={() => setPile(null)}>
              <div className="pile-modal" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                  <h3 className="modal-title">
                    {T[pile.kind]} {T.pileOf} {nameOf(pile.owner)} ({cards.length})
                  </h3>
                  <button type="button" className="btn-action is-ghost" onClick={() => setPile(null)}>
                    {T.close} ✕
                  </button>
                </div>
                <div className="pile-grid">
                  {cards.length === 0 && <span className="detail-empty">{T.empty}</span>}
                  {cards.map((c) => (
                    <GCard
                      key={c.uid}
                      v={c}
                      lang={lang}
                      state={{ selected: selected === c.uid }}
                      onClick={() => {
                        setSelected(c.uid);
                        setPile(null);
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>
          );
        })()}

      {showPicker && (
        <PickModal
          prompt={view.prompt!}
          options={options}
          pickCards={pickCards}
          lang={lang}
          byUid={byUid}
          picked={picked}
          setPicked={setPicked}
          send={send}
          onZoom={setZoomId}
          onHide={() => setPickHidden(true)}
        />
      )}
      {zoomId && <CardZoom id={zoomId} lang={lang} onClose={() => setZoomId(null)} />}

      {view.over && !hideResult && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="result-overlay">
            <div className={`result-title ${view.draw ? "is-draw" : view.winner === me ? "is-win" : "is-lose"}`}>
              {view.draw ? T.drawGame : view.winner === me ? T.youWin : `${nameOf(view.winner ?? undefined)} ${T.winner}`}
            </div>
            {!view.draw && view.winner !== me && <p className="result-sub">{T.youLose}</p>}
            <div className="result-actions">
              <button type="button" className="btn-action is-primary" onClick={() => room.send(ClientMsg.BackToLobby)}>
                {T.backToLobby}
              </button>
              <button type="button" className="btn-action is-ghost" onClick={() => setHideResult(true)}>
                {T.viewBoard}
              </button>
              <button type="button" className="btn-action is-ghost" onClick={onLeave}>
                {T.leaveRoom}
              </button>
            </div>
            <p className="result-sub small-note">{T.backToLobbyHint}</p>
          </div>
        </div>
      )}
      {view.over && hideResult && (
        <button type="button" className="btn-action is-primary result-reopen" onClick={() => setHideResult(false)}>
          {T.showResult}
        </button>
      )}
    </div>
  );
}

type SideTab = "info" | "log" | "chat" | "settings";
const SIDE_TABS: SideTab[] = ["info", "log", "chat", "settings"];
const TAB_LABEL = { info: "tabInfo", log: "tabLog", chat: "tabChat", settings: "tabSettings" } as const;

function loadPref(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function savePref(k: string, v: string): void {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* bỏ qua */
  }
}

/** Ảnh lá bài lớn ở đầu cột phải (giữ chỗ cho art, tên và chỉ số in trên khung). */
function BigCard({ v, detail, lang }: { v?: CardView; detail: ReturnType<typeof cardDetail>; lang: Lang }) {
  const T = dt(lang);
  if (!v || !detail) {
    return (
      <div className="big-card is-back">
        <span className="big-card-back">✦</span>
        <span className="big-card-hint">{T.noCard}</span>
      </div>
    );
  }
  const img = artId(v.cardId, v.token);
  if (img) {
    return (
      <div className="big-card has-image">
        <img src={cardImage(img)} alt={detail.name} />
      </div>
    );
  }
  const typeLine = detail.meta.split(" · ").slice(0, 2).join(" · ");
  return (
    <div className={`big-card ${colorClass(v)}`}>
      <div className="big-card-name">{detail.name}</div>
      <div className="big-card-art">{v.token ? "Token" : ""}</div>
      <div className="big-card-type">{typeLine}</div>
      {detail.stat && <div className="big-card-stat">{detail.stat.split(" (")[0]}</div>}
    </div>
  );
}

/** Tab Chat: tin nhắn trong phòng, mới nhất ở dưới. */
function ChatTab({ chat, me, lang, room }: { chat: ChatMessage[]; me: string; lang: Lang; room: Room }) {
  const T = dt(lang);
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    room.send(ClientMsg.Chat, t.slice(0, CHAT_MAX_LENGTH));
    setText("");
  };
  return (
    <div className="chat-tab">
      <div className="chat-list" ref={listRef}>
        {chat.length === 0 && <span className="detail-empty">{T.chatEmpty}</span>}
        {chat.map((m) => (
          <div key={m.n} className={`chat-msg ${m.from === me ? "is-mine" : ""}`}>
            <span className="chat-name">{m.from === me ? T.you : m.name}</span>
            <span className="chat-text">{m.text}</span>
          </div>
        ))}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={CHAT_MAX_LENGTH} placeholder={T.chatPlaceholder} aria-label={T.chatPlaceholder} />
        <button type="submit" className="side-btn is-on" disabled={!text.trim()}>
          {T.chatSend}
        </button>
      </form>
    </div>
  );
}

function logClass(e: LogEntry): string {
  if (e.key === "damage" || e.key === "destroy" || e.key === "eliminated") return "is-damage";
  if (e.key === "heal") return "is-heal";
  if (["summon", "specialSummon", "fusion", "token", "flipSummon"].includes(e.key)) return "is-summon";
  if (e.key === "attack" || e.key === "attackDirect") return "is-attack";
  if (e.key === "turn") return "is-turn";
  return "";
}

function LpBar({ lp, big }: { lp: number; big?: boolean }) {
  const pct = Math.max(0, Math.min(100, (lp / 8000) * 100));
  return (
    <div className={big ? "player-lp-bar" : "lp-bar-track"}>
      <div className={`lp-bar-fill ${lp <= 2500 ? "is-low" : ""}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Một lá bài (trên bàn, trên tay hoặc trong Mộ). */
function GCard({
  v,
  lang,
  state,
  equipped,
  field,
  onClick,
}: {
  v: CardView;
  lang: Lang;
  state: CardState;
  equipped?: boolean;
  /** Lá trên sân (lá úp của mình vẫn thấy được, nhưng hiện dấu "Úp"). */
  field?: boolean;
  onClick?: () => void;
}) {
  const T = dt(lang);
  const known = !!(v.cardId || v.token);
  const def = v.position === "def";
  const c = v.cardId ? CARD_BY_ID.get(v.cardId) : undefined;
  const name = cardName(v.cardId, lang, v.token);
  const art = artId(v.cardId, v.token);
  const level = v.token?.level ?? (c && (c.type === "monster" || c.type === "fusion") ? c.level : undefined);
  const stats =
    v.atk != null ? `${v.atk}/${v.def}` : c && (c.type === "monster" || c.type === "fusion") ? `${c.atk}/${c.def}` : c?.type === "spell" ? "Spell" : c?.type === "trap" ? "Trap" : "";
  // Lá úp trên sân (của mình hay của đối thủ) đều hiện mặt sau; lá của mình vẫn bấm vào để xem.
  const back = !known || (field && !v.faceUp);
  const cls = [
    "gcard",
    known && !back ? colorClass(v) : "",
    !known ? "is-facedown" : "",
    back ? "is-back" : "",
    known && field && !v.faceUp ? "is-set" : "",
    def ? "is-def" : "",
    state.selected ? "is-selected" : "",
    state.playable ? "is-playable" : "",
    state.targetable ? "is-targetable" : "",
    state.targeted ? "is-targeted" : "",
    state.attacking ? "is-attacking" : "",
    state.attacked ? "is-being-attacked" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      type="button"
      className={cls}
      onClick={onClick}
      aria-label={known ? (back ? `${name} (${T.faceDown})` : name) : T.faceDown}
      title={known && back ? `${name} (${T.faceDown})` : undefined}
      style={back ? { backgroundImage: `url(${cardBack})` } : undefined}
      data-uid={v.uid}
      data-img={back ? "back" : art ? cardImage(art) : ""}
      data-name={known ? name : ""}
      data-def={def ? "1" : undefined}
    >
      {known && back && (
        <>
          <span className="back-name">{name}</span>
          <span className="set-badge">{T.faceDown}</span>
          {state.targeted && <span className="target-badge">{T.targetTag}</span>}
        </>
      )}
      {known && !back && (
        <>
          <span className="card-top">
            <span className="card-name">{name}</span>
            {level != null && <span>★{level}</span>}
          </span>
          {art ? (
            <span className="card-art has-art" style={{ backgroundImage: `url(${cardArt(art)})` }} />
          ) : (
            <span className="card-art">{name}</span>
          )}
          <span className="card-stats">{stats}</span>
          {def && v.faceUp && <span className="def-badge">{T.defense}</span>}
          {equipped && <span className="equip-tag">{T.equipTag}</span>}
          {state.targeted && <span className="target-badge">{T.targetTag}</span>}
        </>
      )}
    </button>
  );
}

interface SeatProps {
  lang: Lang;
  byUid: Map<string, CardView>;
  equipped: Set<string>;
  stateOf: (uid: string) => CardState;
  onCard: (uid: string) => void;
  onPile: (owner: string, kind: "gy" | "banished") => void;
}

/** Một ô trên sân: trống hoặc có lá. */
function Slot({ v, empty, lang, equipped, stateOf, onCard }: { v: CardView | null; empty: string } & SeatProps) {
  return (
    <div className={`zone-slot ${v ? "" : "is-empty"}`} data-empty-label={empty}>
      {v && <GCard v={v} lang={lang} state={stateOf(v.uid)} equipped={equipped.has(v.uid)} field onClick={() => onCard(v.uid)} />}
    </div>
  );
}

/** Ô Mộ / Trục xuất của bạn: số lá và lá trên cùng. */
function PileButton({ title, cards, lang, gyOf, onClick }: { title: string; cards: CardView[]; lang: Lang; gyOf?: string; onClick: () => void }) {
  const top = cards.at(-1);
  return (
    <button type="button" className="zone-pile is-clickable" onClick={onClick} data-gy={gyOf}>
      <span className="zone-pile-title">{title}</span>
      <span className="zone-pile-count">{cards.length}</span>
      {top && <span className="zone-pile-top">{cardName(top.cardId, lang, top.token)}</span>}
    </button>
  );
}

function OpponentSeat({
  p,
  label,
  isOpposite,
  isTurn,
  directAttacked,
  ...seat
}: {
  p: DuelPlayerView;
  label: string;
  isOpposite: boolean;
  isTurn: boolean;
  directAttacked: boolean;
} & SeatProps) {
  const T = dt(seat.lang);
  const cls = [
    "opponent-seat",
    isOpposite ? "is-opposite" : "",
    isTurn ? "is-active-turn" : "",
    p.eliminated ? "is-eliminated" : "",
    !p.connected ? "is-disconnected" : "",
    directAttacked ? "is-direct-attacked" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={cls} data-seat={p.id}>
      <div className="seat-header">
        <div className="seat-identity">
          <span className="seat-avatar" title={label}>
            {p.nickname.slice(0, 1).toUpperCase()}
          </span>
          <div className="seat-name-wrap">
            <span className="seat-name">{p.nickname}</span>
            {p.eliminated ? (
              <span className="seat-tag tag-ko">{T.eliminated}</span>
            ) : !p.connected ? (
              <span className="seat-tag tag-dc">{T.offline}</span>
            ) : (
              isOpposite && <span className="seat-tag tag-opposite">{label}</span>
            )}
          </div>
        </div>
        <div className="seat-meta">
          <span className="mini-counts">
            {T.hand} {p.handCount} · D {p.deckCount} · ED {p.extraCount}
          </span>
          <span className={`lp-pill ${p.lp <= 2500 ? "is-low" : ""}`} data-lp={p.id}>
            {p.lp} LP
          </span>
        </div>
      </div>
      <LpBar lp={p.lp} />
      <div className="opponent-board-area">
        <div className="opponent-zones">
          {/* Sân đối thủ lật ngược: hàng Spell/Trap ở xa, hàng quái hướng vào giữa bàn. */}
          <div className="opponent-zone-row">
            {p.spellTraps.map((c, i) => (
              <Slot key={c?.uid ?? `s${i}`} v={c} empty="S/T" {...seat} />
            ))}
          </div>
          <div className="opponent-zone-row">
            {p.monsters.map((c, i) => (
              <Slot key={c?.uid ?? `m${i}`} v={c} empty="Q" {...seat} />
            ))}
          </div>
        </div>
        <div className="opponent-piles">
          <button type="button" className="mini-pile" onClick={() => seat.onPile(p.id, "gy")} data-gy={p.id}>
            <span>{T.gy}</span>
            <strong>{p.gy.length}</strong>
          </button>
          <button type="button" className="mini-pile" onClick={() => seat.onPile(p.id, "banished")}>
            <span>{T.banished}</span>
            <strong>{p.banished.length}</strong>
          </button>
        </div>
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
  selActions,
  globalActions,
  pickerHidden,
  onShowPicker,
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
  selActions: PromptOption[];
  globalActions: PromptOption[];
  pickerHidden: boolean;
  onShowPicker: () => void;
}) {
  const T = dt(lang);
  const prompt = view.prompt;
  if (!prompt || view.over) {
    return (
      <section className="panel-box prompt-box is-idle">
        <div className="panel-title">
          <span>{T.promptTitle}</span>
        </div>
      </section>
    );
  }
  const mine = prompt.player === me && !!prompt.options;
  const key = prompt.reason.key;
  const tone = key === "respond" ? "is-reaction" : TARGET_KEYS.has(key) ? "is-targeting" : "";

  if (!mine) {
    const what = T.waitReason[key] ?? T.waitOther;
    return (
      <section className="panel-box prompt-box is-waiting">
        <div className="panel-title">
          <span>{T.promptTitle}</span>
          {key !== "main" && key !== "battle" && <Countdown deadline={prompt.deadline} lang={lang} />}
        </div>
        <div className="prompt-question muted-q">
          {T.waiting} <strong>{nameOf(prompt.player)}</strong> {what}…
        </div>
      </section>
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

  if (key === "main" || key === "battle") {
    return (
      <section className="panel-box prompt-box">
        <div className="panel-title">
          <span>{T.phases[view.phase]}</span>
        </div>
        <div className="prompt-question">{text}</div>
        {selActions.length > 0 && (
          <div className="prompt-actions">
            {selActions.map((o) => (
              <button
                key={o.id}
                type="button"
                className={`btn-action ${o.act === "summon" || o.act === "activate" || o.act === "attack" ? "is-primary" : ""}`}
                onClick={() => send([o.id])}
              >
                {T.act[o.act]}
              </button>
            ))}
          </div>
        )}
        <div className="prompt-phase-controls">
          {globalActions.map((o) => (
            <button key={o.id} type="button" className={`btn-action ${o.act === "endTurn" ? "is-danger" : ""}`} onClick={() => send([o.id])}>
              {T.act[o.act]}
            </button>
          ))}
        </div>
      </section>
    );
  }

  const multi = prompt.max > 1 || prompt.min > 1;
  const listed = boardPick ? options.filter((o) => o.act !== "card") : options;
  return (
    <section className={`panel-box prompt-box ${tone}`}>
      <div className="panel-title">
        <span>{T.promptTitle}</span>
        {key !== "attackTarget" && <Countdown deadline={prompt.deadline} lang={lang} />}
      </div>
      <div className="prompt-question">{text}</div>
      {pickerHidden && (
        <button type="button" className="btn-action is-primary" onClick={onShowPicker}>
          {T.openPicker}
        </button>
      )}
      {listed.length > 0 && (
        <div className="prompt-actions">
          {listed.map((o) =>
            multi && o.act === "card" ? (
              <button
                key={o.id}
                type="button"
                className={`btn-action ${picked.includes(o.id) ? "is-on" : ""}`}
                aria-pressed={picked.includes(o.id)}
                onClick={() => setPicked((cur) => (cur.includes(o.id) ? cur.filter((x) => x !== o.id) : cur.length < prompt.max ? [...cur, o.id] : cur))}
              >
                {optLabel(o)}
              </button>
            ) : (
              <button key={o.id} type="button" className={`btn-action ${o.act === "pass" || o.act === "no" ? "is-ghost" : "is-primary"}`} onClick={() => send([o.id])}>
                {optLabel(o)}
              </button>
            ),
          )}
        </div>
      )}
      {multi && (
        <button type="button" className="btn-action is-primary" disabled={picked.length < prompt.min || picked.length > prompt.max} onClick={() => send(picked)}>
          {T.confirm} ({picked.length}/{prompt.max})
        </button>
      )}
    </section>
  );
}

/** Khung chọn lá có hình (như EDOPro): dùng khi tìm bài trong Deck, Mộ, trên tay... */
function PickModal({
  prompt,
  options,
  pickCards,
  lang,
  byUid,
  picked,
  setPicked,
  send,
  onZoom,
  onHide,
}: {
  prompt: NonNullable<DuelView["prompt"]>;
  options: PromptOption[];
  pickCards: PromptOption[];
  lang: Lang;
  byUid: Map<string, CardView>;
  picked: string[];
  setPicked: (f: (cur: string[]) => string[]) => void;
  send: (ids: string[]) => void;
  onZoom: (id: string) => void;
  onHide: () => void;
}) {
  const T = dt(lang);
  const others = options.filter((o) => !pickCards.includes(o));
  const single = prompt.max <= 1;
  const toggle = (id: string) =>
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : single ? [id] : cur.length < prompt.max ? [...cur, id] : cur));
  const ok = picked.length >= Math.max(1, prompt.min) && picked.length <= prompt.max && picked.every((id) => pickCards.some((o) => o.id === id));
  return (
    <div className="modal-backdrop pick-backdrop" role="dialog" aria-modal="true" aria-label={reasonText(prompt.reason, lang)}>
      <div className="pick-modal">
        <div className="modal-header">
          <h3 className="modal-title">
            {reasonText(prompt.reason, lang)}
            {!single && (
              <span className="pick-count">
                {" "}
                ({picked.length}/{prompt.max})
              </span>
            )}
          </h3>
          <span className="pick-timer">
            <Countdown deadline={prompt.deadline} lang={lang} />
          </span>
        </div>
        <p className="pick-hint">{T.pickHint}</p>
        <div className="pick-grid">
          {pickCards.map((o) => {
            const v = o.uid ? byUid.get(o.uid) : undefined;
            const cardId = o.cardId ?? v?.cardId ?? undefined;
            const img = artId(cardId, v?.token);
            const name = cardName(cardId, lang, v?.token);
            const on = picked.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                className={`pick-card ${on ? "is-on" : ""}`}
                aria-pressed={on}
                title={name}
                onClick={() => toggle(o.id)}
                onDoubleClick={() => single && send([o.id])}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (cardId) onZoom(cardId);
                }}
              >
                {img ? <img src={cardImage(img)} alt="" loading="lazy" decoding="async" /> : <span className="pick-noimg">{name}</span>}
                <span className="pick-name">{name}</span>
              </button>
            );
          })}
        </div>
        <div className="pick-actions">
          <button type="button" className="btn-action is-ghost" onClick={onHide}>
            {T.hidePicker}
          </button>
          {others.map((o) => (
            <button key={o.id} type="button" className="btn-action is-ghost" onClick={() => send([o.id])}>
              {T.act[o.act] ?? o.act}
            </button>
          ))}
          <button type="button" className="btn-action is-primary" disabled={!ok} onClick={() => send(picked)}>
            {T.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
