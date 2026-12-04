// Logic phòng chờ, tách riêng khỏi Colyseus để kiểm thử dễ dàng.
import {
  DEFAULT_DRAFT_SETTINGS,
  MAX_PLAYERS,
  cleanSettings,
  type DraftSettings,
  MIN_PLAYERS_TO_START,
  type LobbyView,
  type RoomPhase,
} from "@duel/shared";

export interface LobbyPlayer {
  id: string;
  nickname: string;
  seat: number;
  connected: boolean;
  joinedAt: number;
  /** Đã rời hẳn sau khi trận bắt đầu (giữ lại để draft/deck chạy tiếp). */
  left: boolean;
  /** Người chơi máy. */
  bot: boolean;
}

/** Tên cho người chơi máy (thêm chữ "(máy)" ở giao diện). */
const BOT_NAMES = ["Paimon", "Pom-Pom", "Bangboo", "Elf", "Ai-chan", "Fofo"];

export class Lobby {
  readonly players = new Map<string, LobbyPlayer>();
  phase: RoomPhase = "lobby";
  hostId: string | null = null;
  settings: DraftSettings = { ...DEFAULT_DRAFT_SETTINGS };
  private clock = 0;
  private botCount = 0;

  constructor(readonly roomId: string) {}

  get size(): number {
    return this.players.size;
  }

  /** Thêm người chơi vào ghế trống đầu tiên. Ném lỗi nếu phòng đầy hoặc đã bắt đầu. */
  addPlayer(id: string, nickname: string): LobbyPlayer {
    if (this.phase !== "lobby") throw new Error("game_started");
    if (this.players.size >= MAX_PLAYERS) throw new Error("room_full");
    const taken = new Set([...this.players.values()].map((p) => p.seat));
    let seat = 0;
    while (taken.has(seat)) seat++;
    const player: LobbyPlayer = {
      id,
      nickname: this.uniqueNickname(nickname, id),
      seat,
      connected: true,
      joinedAt: this.clock++,
      left: false,
      bot: false,
    };
    this.players.set(id, player);
    if (this.hostId === null) this.hostId = id;
    return player;
  }

  /**
   * Người chơi rời hẳn phòng. Nếu là chủ phòng, người vào sớm nhất còn lại làm chủ.
   * Sau khi trận đã bắt đầu thì giữ chỗ (đánh dấu đã rời) để draft và xếp deck chạy tiếp.
   */
  removePlayer(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === "lobby") {
      this.players.delete(id);
    } else {
      p.left = true;
      p.connected = false;
    }
    if (this.hostId === id) {
      const next = [...this.players.values()].filter((x) => !x.left && !x.bot).sort((a, b) => a.joinedAt - b.joinedAt)[0];
      this.hostId = next ? next.id : null;
    }
  }

  /** Ván đã xong: cả phòng quay về phòng chờ. Người đã rời hẳn thì bỏ khỏi ghế. */
  backToLobby(): void {
    if (this.phase === "lobby") return;
    for (const p of [...this.players.values()]) if (p.left) this.players.delete(p.id);
    this.phase = "lobby";
    if (this.hostId === null || !this.players.has(this.hostId)) {
      const next = [...this.players.values()].filter((x) => !x.bot).sort((a, b) => a.joinedAt - b.joinedAt)[0];
      this.hostId = next ? next.id : null;
    }
  }

  /** Chủ phòng thêm 1 máy vào ghế trống đầu tiên. */
  addBot(byId: string): "not_host" | "wrong_phase" | "room_full" | null {
    if (this.phase !== "lobby") return "wrong_phase";
    if (byId !== this.hostId) return "not_host";
    if (this.players.size >= MAX_PLAYERS) return "room_full";
    const used = new Set([...this.players.values()].map((p) => p.nickname));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${this.botCount + 1}`;
    const p = this.addPlayer(`bot-${++this.botCount}`, name);
    p.bot = true;
    return null;
  }

  /** Chủ phòng bỏ 1 máy khỏi phòng chờ. */
  removeBot(byId: string, botId: unknown): "not_host" | "wrong_phase" | null {
    if (this.phase !== "lobby") return "wrong_phase";
    if (byId !== this.hostId) return "not_host";
    const p = typeof botId === "string" ? this.players.get(botId) : undefined;
    if (p?.bot) this.players.delete(p.id);
    return null;
  }

  isBot(id: string): boolean {
    return this.players.get(id)?.bot ?? false;
  }

  /** Còn người thật (chưa rời) trong phòng không. */
  hasHumans(): boolean {
    return [...this.players.values()].some((p) => !p.bot && !p.left);
  }

  isGone(id: string): boolean {
    return this.players.get(id)?.left ?? true;
  }

  /** Chủ phòng đổi cài đặt draft, chỉ khi còn ở phòng chờ. */
  setSettings(byId: string, raw: unknown): "not_host" | "wrong_phase" | null {
    if (this.phase !== "lobby") return "wrong_phase";
    if (byId !== this.hostId) return "not_host";
    this.settings = cleanSettings(raw, this.settings);
    return null;
  }

  /** Người chơi theo thứ tự ghế (chiều kim đồng hồ). */
  seated(): LobbyPlayer[] {
    return [...this.players.values()].sort((a, b) => a.seat - b.seat);
  }

  setConnected(id: string, connected: boolean): void {
    const p = this.players.get(id);
    if (p) p.connected = connected;
  }

  rename(id: string, nickname: string): void {
    const p = this.players.get(id);
    if (p) p.nickname = this.uniqueNickname(nickname, id);
  }

  canStart(): boolean {
    const connected = [...this.players.values()].filter((p) => p.connected).length;
    return this.phase === "lobby" && connected >= MIN_PLAYERS_TO_START && connected === this.players.size;
  }

  /** Chủ phòng bấm bắt đầu. Trả về mã lỗi, hoặc null nếu thành công. */
  start(byId: string): "not_host" | "not_enough_players" | "wrong_phase" | null {
    if (this.phase !== "lobby") return "wrong_phase";
    if (byId !== this.hostId) return "not_host";
    if (!this.canStart()) return "not_enough_players";
    this.phase = "draft";
    return null;
  }

  /** Phần mỗi người được thấy. Ở phòng chờ ai cũng thấy như nhau, trừ cờ isYou. */
  viewFor(viewerId: string): LobbyView {
    const players = [...this.players.values()]
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        id: p.id,
        nickname: p.nickname,
        seat: p.seat,
        isHost: p.id === this.hostId,
        connected: p.connected,
        isYou: p.id === viewerId,
        isBot: p.bot,
      }));
    return {
      roomId: this.roomId,
      phase: this.phase,
      players,
      maxPlayers: MAX_PLAYERS,
      canStart: this.canStart(),
      settings: { ...this.settings },
    };
  }

  /** Hai người trùng tên thì thêm số phía sau: "Minh", "Minh 2". */
  private uniqueNickname(nickname: string, selfId: string): string {
    const others = new Set(
      [...this.players.values()].filter((p) => p.id !== selfId).map((p) => p.nickname.toLowerCase()),
    );
    if (!others.has(nickname.toLowerCase())) return nickname;
    let n = 2;
    while (others.has(`${nickname} ${n}`.toLowerCase())) n++;
    return `${nickname} ${n}`;
  }
}
