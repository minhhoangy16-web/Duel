// Kiểu dữ liệu dùng chung giữa máy chủ (server) và trang web (client).
// Máy chủ là "trọng tài": nó giữ toàn bộ trạng thái và chỉ gửi cho mỗi người
// phần họ được phép thấy.

export const ROOM_NAME = "duel";
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS_TO_START = 2;
export const NICKNAME_MAX_LENGTH = 16;
/** Số giây giữ chỗ cho người rớt mạng trước khi coi như rời phòng. */
export const RECONNECT_SECONDS = 120;

export type RoomPhase = "lobby" | "draft";

export interface LobbyPlayerView {
  id: string;
  nickname: string;
  seat: number;
  isHost: boolean;
  connected: boolean;
  isYou: boolean;
}

export interface LobbyView {
  roomId: string;
  phase: RoomPhase;
  players: LobbyPlayerView[];
  maxPlayers: number;
  canStart: boolean;
}

/** Tùy chọn gửi khi tạo hoặc vào phòng. */
export interface JoinOptions {
  nickname: string;
}

/** Tin nhắn client -> server. */
export const ClientMsg = {
  StartGame: "startGame",
  Rename: "rename",
} as const;

/** Tin nhắn server -> client. */
export const ServerMsg = {
  Lobby: "lobby",
  Error: "error",
} as const;

export interface ErrorPayload {
  code: "not_host" | "not_enough_players" | "bad_nickname" | "wrong_phase";
}

/** Làm sạch nickname: bỏ khoảng trắng thừa, cắt độ dài. Trả về null nếu rỗng. */
export function cleanNickname(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/\s+/g, " ").trim().slice(0, NICKNAME_MAX_LENGTH);
  return name.length > 0 ? name : null;
}

export * from "./cards/index.ts";
