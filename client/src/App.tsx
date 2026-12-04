import { useEffect, useState } from "react";
import type { Room } from "@colyseus/sdk";
import {
  ClientMsg,
  MAX_PLAYERS,
  NICKNAME_MAX_LENGTH,
  DRAFT_MODES,
  PICK_SECONDS_OPTIONS,
  ServerMsg,
  cleanNickname,
  type DraftMode,
  type DraftSettings,
  type ErrorPayload,
  type LobbyView,
  type ChatMessage,
} from "@duel/shared";
import { createRoom, forget, joinRoom, tryReconnect } from "./net.ts";
import { t, type Lang, type TextKey } from "./i18n.ts";
import { DraftScreen } from "./Draft.tsx";
import { DeckBuilder } from "./DeckBuilder.tsx";
import { Board } from "./duel/Board.tsx";

const MODE_LABEL: Record<DraftMode, "modePass" | "modeOpen" | "modeSealed" | "modeTower" | "modeAuction"> = {
  pass: "modePass",
  open: "modeOpen",
  sealed: "modeSealed",
  tower: "modeTower",
  auction: "modeAuction",
};

function load(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* bỏ qua */
  }
}

function joinErrorKey(err: unknown): TextKey {
  const msg = String((err as { message?: string })?.message ?? err).toLowerCase();
  if (msg.includes("full") || msg.includes("locked")) return "err_room_full";
  if (msg.includes("not found") || msg.includes("invalid")) return "err_not_found";
  if (msg.includes("bad_nickname")) return "err_bad_nickname";
  return "err_generic";
}

export function App() {
  const [lang, setLang] = useState<Lang>(() => (load("duel.lang", "vi") === "en" ? "en" : "vi"));
  const [nickname, setNickname] = useState(() => load("duel.nickname", ""));
  const [room, setRoom] = useState<Room | null>(null);
  const [lobby, setLobby] = useState<LobbyView | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<TextKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [chat, setChat] = useState<ChatMessage[]>([]);

  const invitedRoomId = new URLSearchParams(location.search).get("room");

  useEffect(() => {
    tryReconnect().then((r) => {
      if (r) attach(r);
      setBusy(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function switchLang() {
    const next = lang === "vi" ? "en" : "vi";
    setLang(next);
    save("duel.lang", next);
  }

  function attach(r: Room) {
    setRoom(r);
    r.onMessage(ServerMsg.Lobby, (view: LobbyView) => {
      setLobby(view);
      setError(null);
      const url = new URL(location.href);
      url.searchParams.set("room", view.roomId);
      history.replaceState(null, "", url);
    });
    r.onMessage(ServerMsg.Error, (e: ErrorPayload) => setError(`err_${e.code}` as TextKey));
    setChat([]);
    r.onMessage(ServerMsg.Chat, (m: ChatMessage) => setChat((cur) => [...cur.slice(-99), m]));
    r.onLeave(() => {
      setRoom(null);
      setLobby(null);
    });
  }

  async function enter() {
    const name = cleanNickname(nickname);
    if (!name) return setError("err_bad_nickname");
    save("duel.nickname", name);
    setBusy(true);
    setError(null);
    try {
      const r = invitedRoomId ? await joinRoom(invitedRoomId, { nickname: name }) : await createRoom({ nickname: name });
      attach(r);
    } catch (err) {
      setError(joinErrorKey(err));
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    forget();
    await room?.leave(true);
    const url = new URL(location.href);
    url.searchParams.delete("room");
    history.replaceState(null, "", url);
    setRoom(null);
    setLobby(null);
  }

  function copyLink() {
    navigator.clipboard?.writeText(location.href).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  const header = (
    <header className="topbar">
      <span className="brand">Duel</span>
      <button type="button" className="ghost" onClick={switchLang} aria-label="Language">
        {lang === "vi" ? "VI | en" : "vi | EN"}
      </button>
    </header>
  );

  if (!room || !lobby) {
    return (
      <div className="page">
        {header}
        <main className="home">
          <h1>Duel</h1>
          <p className="muted">{t(lang, "tagline")}</p>
          {invitedRoomId && <p>{t(lang, "invitedTo")}</p>}
          <form
            className="card form"
            onSubmit={(e) => {
              e.preventDefault();
              enter();
            }}
          >
            <label>
              {t(lang, "nickname")}
              <input
                value={nickname}
                maxLength={NICKNAME_MAX_LENGTH}
                placeholder={t(lang, "nicknamePlaceholder")}
                onChange={(e) => setNickname(e.target.value)}
                autoFocus
              />
            </label>
            <button type="submit" className="primary" disabled={busy}>
              {busy ? t(lang, "joining") : invitedRoomId ? t(lang, "joinRoom") : t(lang, "createRoom")}
            </button>
            {error && <p className="error">{t(lang, error)}</p>}
          </form>
        </main>
      </div>
    );
  }

  const me = lobby.players.find((p) => p.isYou);
  const seats = Array.from({ length: MAX_PLAYERS }, (_, i) => lobby.players.find((p) => p.seat === i) ?? null);
  const errorLine = error && <p className="error">{t(lang, error)}</p>;
  const leaveButton = (
    <button type="button" className="ghost leave" onClick={leave}>
      {t(lang, "leave")}
    </button>
  );

  if (lobby.phase === "draft" && lobby.draft) {
    return (
      <div className="page">
        {header}
        <main className="wide">
          <DraftScreen view={lobby.draft} room={room} lang={lang} />
          {errorLine}
          {leaveButton}
        </main>
      </div>
    );
  }

  if (lobby.phase === "duel" && lobby.duel) {
    return (
      <div className="page duel-page">
        <Board
          view={lobby.duel}
          room={room}
          lang={lang}
          me={room.sessionId}
          chat={chat}
          onSwitchLang={switchLang}
          onLeave={leave}
          controls={
            <>
              {errorLine}
              {leaveButton}
            </>
          }
        />
      </div>
    );
  }

  if (lobby.phase === "deckbuild" && lobby.deck) {
    return (
      <div className="page">
        {header}
        <main className="wide">
          <DeckBuilder view={lobby.deck} room={room} lang={lang} locked={false} />
          {errorLine}
          {leaveButton}
        </main>
      </div>
    );
  }

  const isHost = !!me?.isHost;
  const setSettings = (patch: Partial<DraftSettings>) => room.send(ClientMsg.SetSettings, patch);
  const st = lobby.settings;

  return (
    <div className="page">
      {header}
      <main className="lobby">
        <h1>{t(lang, "lobby")}</h1>
        <div className="card invite">
          <span className="muted">{t(lang, "inviteLink")}</span>
          <code>{location.href}</code>
          <button type="button" className="ghost" onClick={copyLink}>
            {copied ? t(lang, "copied") : t(lang, "copy")}
          </button>
        </div>

        <ul className="seats">
          {seats.map((p, i) => (
            <li key={i} className={`seat card ${p?.isYou ? "you" : ""} ${p ? "" : "empty"}`}>
              {p ? (
                <>
                  <span className="avatar">{p.nickname.slice(0, 1).toUpperCase()}</span>
                  <span className="name">{p.nickname}</span>
                  <span className="tags">
                    {p.isHost && <span className="tag gold">{t(lang, "host")}</span>}
                    {p.isYou && <span className="tag">{t(lang, "you")}</span>}
                    {p.isBot && <span className="tag bot">{t(lang, "bot")}</span>}
                    {!p.connected && <span className="tag warn">{t(lang, "offline")}</span>}
                  </span>
                  {p.isBot && isHost && (
                    <button type="button" className="ghost small" onClick={() => room.send(ClientMsg.RemoveBot, p.id)}>
                      {t(lang, "removeBot")}
                    </button>
                  )}
                </>
              ) : isHost ? (
                <button type="button" className="ghost" onClick={() => room.send(ClientMsg.AddBot)}>
                  {t(lang, "addBot")}
                </button>
              ) : (
                <span className="muted">{t(lang, "emptySeat")}</span>
              )}
            </li>
          ))}
        </ul>
        <p className="muted small bot-hint">{t(lang, "botHint")}</p>

        <section className="card settings">
          <h2>{t(lang, "settings")}</h2>
          <div className="setting">
            <span className="label">{t(lang, "draftMode")}</span>
            <div className="seg" role="radiogroup">
              {DRAFT_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={st.mode === m}
                  className={st.mode === m ? "on" : ""}
                  disabled={!isHost}
                  onClick={() => setSettings({ mode: m })}
                >
                  {t(lang, MODE_LABEL[m])}
                </button>
              ))}
            </div>
            <span className="muted small">{t(lang, `${MODE_LABEL[st.mode]}Hint` as TextKey)}</span>
          </div>
          <div className="setting">
            <span className="label">{t(lang, "backDraft")}</span>
            <div className="seg" role="radiogroup">
              {[true, false].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  role="radio"
                  aria-checked={st.backDraft === v}
                  className={st.backDraft === v ? "on" : ""}
                  disabled={!isHost}
                  onClick={() => setSettings({ backDraft: v })}
                >
                  {t(lang, v ? "on" : "off")}
                </button>
              ))}
            </div>
            <span className="muted small">{t(lang, "backDraftHint")}</span>
          </div>
          <div className="setting">
            <span className="label">{t(lang, "pickTime")}</span>
            {(st.mode === "tower" || st.mode === "auction" || st.mode === "sealed") && (
              <span className="muted small">{st.mode === "sealed" ? "—" : t(lang, "quickTime")}</span>
            )}
            <div className="seg" role="radiogroup">
              {(st.mode === "pass" || st.mode === "open" ? PICK_SECONDS_OPTIONS : []).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  role="radio"
                  aria-checked={st.pickSeconds === sec}
                  className={st.pickSeconds === sec ? "on" : ""}
                  disabled={!isHost}
                  onClick={() => setSettings({ pickSeconds: sec })}
                >
                  {sec} {t(lang, "seconds")}
                </button>
              ))}
            </div>
          </div>
        </section>

        {isHost ? (
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={!lobby.canStart}
              onClick={() => room.send(ClientMsg.StartGame)}
            >
              {t(lang, "start")}
            </button>
            {!lobby.canStart && <span className="muted">{t(lang, "needPlayers")}</span>}
          </div>
        ) : (
          <p className="muted">{t(lang, "waitHost")}</p>
        )}

        {errorLine}
        {leaveButton}
      </main>
    </div>
  );
}
