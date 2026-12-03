import { useEffect, useState } from "react";
import type { Room } from "@colyseus/sdk";
import {
  ClientMsg,
  MAX_PLAYERS,
  NICKNAME_MAX_LENGTH,
  ServerMsg,
  cleanNickname,
  type ErrorPayload,
  type LobbyView,
} from "@duel/shared";
import { createRoom, forget, joinRoom, tryReconnect } from "./net.ts";
import { t, type Lang, type TextKey } from "./i18n.ts";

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
      const url = new URL(location.href);
      url.searchParams.set("room", view.roomId);
      history.replaceState(null, "", url);
    });
    r.onMessage(ServerMsg.Error, (e: ErrorPayload) => setError(`err_${e.code}` as TextKey));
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
                    {!p.connected && <span className="tag warn">{t(lang, "offline")}</span>}
                  </span>
                </>
              ) : (
                <span className="muted">{t(lang, "emptySeat")}</span>
              )}
            </li>
          ))}
        </ul>

        {lobby.phase === "draft" ? (
          <p className="card notice">{t(lang, "draftSoon")}</p>
        ) : me?.isHost ? (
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

        {error && <p className="error">{t(lang, error)}</p>}
        <button type="button" className="ghost leave" onClick={leave}>
          {t(lang, "leave")}
        </button>
      </main>
    </div>
  );
}
