// Một phòng chơi trên máy chủ: phòng chờ → draft → xếp deck → (M3) đấu.
import { Room, type Client, type Delayed } from "colyseus";
import {
  CUBE,
  ClientMsg,
  MAX_PLAYERS,
  RECONNECT_SECONDS,
  ServerMsg,
  cleanChat,
  cleanNickname,
  type ChatMessage,
  type ErrorPayload,
  type JoinOptions,
  type LobbyView,
} from "@duel/shared";
import { Lobby } from "./lobby.ts";
import { Draft, type DraftSeat } from "./draft.ts";
import { DeckBuild } from "./deckbuild.ts";
import { Duel } from "./duel/engine.ts";
import { botAnswer, botBid, botBuildDeck, botChoosePacks, botDraftPick } from "./bot.ts";

/** Máy chờ một chút trước khi trả lời, để người chơi kịp thấy chuyện gì xảy ra (và hiệu ứng hình kịp chạy). */
const BOT_DELAY_MS = { turn: 1000, respond: 500, choose: 700 } as const;

export class DuelRoom extends Room {
  maxClients = MAX_PLAYERS;
  private lobby!: Lobby;
  private draft: Draft | null = null;
  private deckBuild: DeckBuild | null = null;
  private duel: Duel | null = null;
  private seats: DraftSeat[] = [];
  private timer: Delayed | null = null;
  private chatN = 0;
  private lastChat = new Map<string, number>();
  private botTimer: Delayed | null = null;
  /** Số lần mỗi máy đã chọn mỗi lựa chọn trong lượt hiện tại (để máy không lặp mãi). */
  private botTried = new Map<string, { turn: number; tried: Map<string, number> }>();

  onCreate(): void {
    this.lobby = new Lobby(this.roomId);
    // Phòng riêng tư: chỉ vào được bằng link có mã phòng, không hiện trong danh sách công khai.
    this.setPrivate(true);

    this.onMessage(ClientMsg.StartGame, (client) => {
      const err = this.lobby.start(client.sessionId);
      if (err) return this.sendError(client, err);
      this.lock();
      this.startDraft();
      // Máy chọn bài ngay trong lượt draft đầu tiên.
      this.afterDraftChange();
    });

    this.onMessage(ClientMsg.BackToLobby, (client) => {
      if (this.lobby.phase !== "duel" || !this.duel?.over) return this.sendError(client, "wrong_phase");
      this.backToLobby();
    });

    this.onMessage(ClientMsg.AddBot, (client) => {
      const err = this.lobby.addBot(client.sessionId);
      if (err) return this.sendError(client, err);
      this.broadcastState();
    });

    this.onMessage(ClientMsg.RemoveBot, (client, botId: unknown) => {
      const err = this.lobby.removeBot(client.sessionId, botId);
      if (err) return this.sendError(client, err);
      this.broadcastState();
    });

    this.onMessage(ClientMsg.Rename, (client, nickname: unknown) => {
      const name = cleanNickname(nickname);
      if (!name) return this.sendError(client, "bad_nickname");
      this.lobby.rename(client.sessionId, name);
      this.broadcastState();
    });

    this.onMessage(ClientMsg.SetSettings, (client, raw: unknown) => {
      const err = this.lobby.setSettings(client.sessionId, raw);
      if (err) return this.sendError(client, err);
      this.broadcastState();
    });

    this.onMessage(ClientMsg.Pick, (client, cardIds: unknown) => {
      if (!this.draft || this.lobby.phase !== "draft") return this.sendError(client, "wrong_phase");
      const err = this.draft.pick(client.sessionId, cardIds);
      if (err) return this.sendError(client, err);
      this.afterDraftChange();
    });

    this.onMessage(ClientMsg.ChoosePacks, (client, packIds: unknown) => {
      if (!this.draft || this.lobby.phase !== "draft") return this.sendError(client, "wrong_phase");
      const err = this.draft.choosePacks(client.sessionId, packIds);
      if (err) return this.sendError(client, err);
      this.afterDraftChange();
    });

    this.onMessage(ClientMsg.PacksOpened, (client) => {
      if (!this.draft || this.lobby.phase !== "draft") return this.sendError(client, "wrong_phase");
      const err = this.draft.packsOpened(client.sessionId);
      if (err) return this.sendError(client, err);
      this.afterDraftChange();
    });

    this.onMessage(ClientMsg.Bid, (client, amount: unknown) => {
      if (!this.draft || this.lobby.phase !== "draft") return this.sendError(client, "wrong_phase");
      const err = this.draft.bid(client.sessionId, amount);
      if (err) return this.sendError(client, err);
      this.afterDraftChange();
    });

    this.onMessage(ClientMsg.SetDeck, (client, cardIds: unknown) => {
      if (!this.deckBuild || this.lobby.phase !== "deckbuild") return this.sendError(client, "wrong_phase");
      const err = this.deckBuild.setDeck(client.sessionId, cardIds);
      if (err) return this.sendError(client, err);
      this.broadcastState();
    });

    this.onMessage(ClientMsg.Answer, (client, ids: unknown) => {
      if (!this.duel || this.lobby.phase !== "duel") return this.sendError(client, "wrong_phase");
      const err = this.duel.answer(client.sessionId, ids);
      if (err) return this.sendError(client, err);
      this.afterDuelChange();
    });

    this.onMessage(ClientMsg.Surrender, (client) => {
      if (!this.duel || this.lobby.phase !== "duel") return this.sendError(client, "wrong_phase");
      this.duel.concede(client.sessionId);
      this.afterDuelChange();
    });

    this.onMessage(ClientMsg.Chat, (client, raw: unknown) => {
      const text = cleanChat(raw);
      const p = this.lobby.seated().find((x) => x.id === client.sessionId);
      if (!text || !p) return;
      // Chống spam: tối đa 1 tin mỗi 0,5 giây.
      const now = Date.now();
      if (now - (this.lastChat.get(client.sessionId) ?? 0) < 500) return;
      this.lastChat.set(client.sessionId, now);
      this.broadcast(ServerMsg.Chat, { n: ++this.chatN, from: p.id, name: p.nickname, text } satisfies ChatMessage);
    });

    this.onMessage(ClientMsg.Ready, (client, ready: unknown) => {
      if (!this.deckBuild || this.lobby.phase !== "deckbuild") return this.sendError(client, "wrong_phase");
      const err = this.deckBuild.setReady(client.sessionId, ready);
      if (err) return this.sendError(client, err);
      this.checkAllReady();
      this.broadcastState();
    });
  }

  onJoin(client: Client, options: JoinOptions): void {
    const name = cleanNickname(options?.nickname);
    if (!name) throw new Error("bad_nickname");
    this.lobby.addPlayer(client.sessionId, name);
    this.broadcastState();
  }

  /** Rớt mạng (không chủ động rời): giữ chỗ RECONNECT_SECONDS giây. */
  async onDrop(client: Client): Promise<void> {
    this.lobby.setConnected(client.sessionId, false);
    this.duel?.setConnected(client.sessionId, false);
    this.broadcastState();
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      this.playerGone(client.sessionId);
    }
  }

  onReconnect(client: Client): void {
    this.lobby.setConnected(client.sessionId, true);
    this.duel?.setConnected(client.sessionId, true);
    this.broadcastState();
  }

  /** Chủ động rời phòng. */
  onLeave(client: Client): void {
    if (!this.lobby.players.has(client.sessionId)) return;
    this.playerGone(client.sessionId);
  }

  onDispose(): void {
    this.timer?.clear();
    this.botTimer?.clear();
  }

  private playerGone(id: string): void {
    this.lobby.removePlayer(id);
    if (this.lobby.phase === "duel" && this.duel) {
      this.duel.concede(id);
      this.afterDuelChange();
    } else if (this.lobby.phase === "draft") this.afterDraftChange();
    else {
      if (this.lobby.phase === "deckbuild") this.checkAllReady();
      this.broadcastState();
    }
  }

  /** Ván xong: bỏ draft/deck/trận cũ, cả phòng về phòng chờ. */
  private backToLobby(): void {
    this.timer?.clear();
    this.timer = null;
    this.botTimer?.clear();
    this.botTimer = null;
    this.draft = null;
    this.deckBuild = null;
    this.duel = null;
    this.seats = [];
    this.botTried.clear();
    this.lobby.backToLobby();
    void this.unlock();
    this.broadcastState();
  }

  // ---------- Draft ----------

  private startDraft(): void {
    this.seats = this.lobby.seated().map((p) => ({ id: p.id, nickname: p.nickname }));
    this.draft = new Draft(
      this.seats,
      this.lobby.settings,
      CUBE.map((c) => c.id),
      Math.random,
      Date.now,
      { packs: true },
    );
    this.scheduleTimer();
  }

  /** Sau mỗi lần chọn: chọn hộ người đã rời, chuyển sang xếp deck nếu draft xong, hẹn giờ lại. */
  private afterDraftChange(): void {
    const draft = this.draft;
    if (!draft) return;
    for (let guard = 0; guard < 1000 && !draft.done; guard++) {
      const bot = this.seats.find((s) => this.lobby.isBot(s.id) && draft.needsAction(s.id));
      if (bot) {
        if (draft.stage === "packs") {
          if (draft.canChoosePacks(bot.id)) draft.choosePacks(bot.id, botChoosePacks(draft.packOffers(bot.id), draft.packTake, Math.random));
          else draft.packsOpened(bot.id);
        } else if (draft.canBid(bot.id)) draft.bid(bot.id, botBid(draft.currentLot(), draft.pointsOf(bot.id), draft.lotsNeeded(bot.id), Math.random));
        else draft.pick(bot.id, botDraftPick(draft.currentPack(bot.id)!, draft.pickCount(bot.id), Math.random));
        continue;
      }
      const gone = this.seats.find((s) => this.lobby.isGone(s.id) && draft.needsAction(s.id));
      if (!gone) break;
      draft.autoPick(gone.id);
    }
    if (draft.done) {
      this.timer?.clear();
      this.timer = null;
      this.lobby.phase = "deckbuild";
      this.deckBuild = new DeckBuild(this.seats, draft.pools, this.lobby.settings.backDraft);
      // Máy xếp deck và sẵn sàng ngay.
      for (const s of this.seats) {
        if (!this.lobby.isBot(s.id)) continue;
        this.deckBuild.setDeck(s.id, botBuildDeck(this.deckBuild.viewFor(s.id)!.pool));
        this.deckBuild.setReady(s.id, true);
      }
    } else {
      this.scheduleTimer();
    }
    this.broadcastState();
  }

  private scheduleTimer(): void {
    this.timer?.clear();
    this.timer = null;
    const at = this.lobby.phase === "duel" ? this.duel?.nextDeadline() : this.draft?.nextDeadline();
    if (at == null) return;
    const wait = Math.max(0, at - Date.now()) + 50;
    this.timer = this.clock.setTimeout(() => {
      this.timer = null;
      if (this.lobby.phase === "duel") {
        this.duel?.tick();
        this.afterDuelChange();
      } else if (this.draft?.tick()) this.afterDraftChange();
      else this.scheduleTimer();
    }, wait);
  }

  // ---------- Xếp deck ----------

  private checkAllReady(): void {
    if (this.deckBuild && this.lobby.phase === "deckbuild" && this.deckBuild.allReady((id) => this.lobby.isGone(id))) {
      this.startDuel();
    }
  }

  // ---------- Trận đấu ----------

  private startDuel(): void {
    const build = this.deckBuild!;
    const seats = this.seats
      .filter((s) => !this.lobby.isGone(s.id))
      .map((s) => ({ id: s.id, nickname: this.lobby.players.get(s.id)?.nickname ?? s.nickname, ...build.deckOf(s.id)! }));
    this.lobby.phase = "duel";
    this.duel = new Duel(seats);
    for (const s of seats) if (!this.lobby.players.get(s.id)?.connected) this.duel.setConnected(s.id, false);
    this.scheduleTimer();
    this.scheduleBot();
  }

  private afterDuelChange(): void {
    this.scheduleTimer();
    this.scheduleBot();
    this.broadcastState();
  }

  /** Nếu đang chờ một máy trả lời thì hẹn giờ cho máy trả lời. */
  private scheduleBot(): void {
    this.botTimer?.clear();
    this.botTimer = null;
    const duel = this.duel;
    const cur = duel?.current;
    if (!duel || duel.over || !cur || !this.lobby.isBot(cur.ask.player)) return;
    const ask = cur.ask;
    this.botTimer = this.clock.setTimeout(() => {
      this.botTimer = null;
      if (this.duel?.current?.ask !== ask) return this.scheduleBot();
      const view = duel.viewFor(ask.player);
      let memo = this.botTried.get(ask.player);
      if (!memo || memo.turn !== view.turn) this.botTried.set(ask.player, (memo = { turn: view.turn, tried: new Map() }));
      let answer: string[];
      try {
        answer = botAnswer(ask, view, ask.player, Math.random, memo.tried);
      } catch {
        answer = duel.autoAnswer(ask);
      }
      for (const id of answer) memo.tried.set(id, (memo.tried.get(id) ?? 0) + 1);
      // Câu trả lời của máy không hợp lệ thì dùng câu trả lời mặc định.
      if (duel.answer(ask.player, answer)) duel.answer(ask.player, duel.autoAnswer(ask));
      this.afterDuelChange();
    }, BOT_DELAY_MS[ask.timer]);
  }

  // ---------- Gửi trạng thái ----------

  private broadcastState(): void {
    for (const client of this.clients) {
      const id = client.sessionId;
      const view: LobbyView = this.lobby.viewFor(id);
      if (this.lobby.phase === "draft" && this.draft) view.draft = this.draft.viewFor(id);
      if (this.lobby.phase === "deckbuild" && this.deckBuild) view.deck = this.deckBuild.viewFor(id);
      if (this.lobby.phase === "duel" && this.duel) view.duel = this.duel.viewFor(id);
      client.send(ServerMsg.Lobby, view);
    }
  }

  private sendError(client: Client, code: ErrorPayload["code"]): void {
    client.send(ServerMsg.Error, { code } satisfies ErrorPayload);
  }
}
