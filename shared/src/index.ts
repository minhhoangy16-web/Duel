// Kiểu dữ liệu dùng chung giữa máy chủ (server) và trang web (client).
// Máy chủ là "trọng tài": nó giữ toàn bộ trạng thái và chỉ gửi cho mỗi người
// phần họ được phép thấy.

import type { DeckView, DraftSettings, DraftView } from "./draft.ts";
import type { DuelView } from "./duel.ts";

export const ROOM_NAME = "duel";
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS_TO_START = 2;
export const NICKNAME_MAX_LENGTH = 16;
/** Số giây giữ chỗ cho người rớt mạng trước khi coi như rời phòng. */
export const RECONNECT_SECONDS = 120;

export type RoomPhase = "lobby" | "draft" | "deckbuild" | "duel";

export interface LobbyPlayerView {
  id: string;
  nickname: string;
  seat: number;
  isHost: boolean;
  connected: boolean;
  isYou: boolean;
  /** Người chơi máy (chủ phòng thêm vào ghế trống). */
  isBot: boolean;
}

export interface LobbyView {
  roomId: string;
  phase: RoomPhase;
  players: LobbyPlayerView[];
  maxPlayers: number;
  canStart: boolean;
  settings: DraftSettings;
  /** Chỉ có khi đang draft. */
  draft?: DraftView;
  /** Chỉ có khi đang xếp deck hoặc đã xếp xong. */
  deck?: DeckView;
  /** Chỉ có khi đang đấu. */
  duel?: DuelView;
}

/** Tùy chọn gửi khi tạo hoặc vào phòng. */
export interface JoinOptions {
  nickname: string;
}

/** Tin nhắn client -> server. */
export const ClientMsg = {
  StartGame: "startGame",
  Rename: "rename",
  /** Chủ phòng đổi cài đặt draft: Partial<DraftSettings>. */
  SetSettings: "setSettings",
  /** Chọn lá trong draft: string[] mã lá. */
  Pick: "pick",
  /** Màn mở pack: string[] id các pack đã chọn. */
  ChoosePacks: "choosePacks",
  /** Màn mở pack: đã xem xong hiệu ứng xé pack. */
  PacksOpened: "packsOpened",
  /** Auction Draft: đặt giá cho lô hiện tại: number điểm. */
  Bid: "bid",
  /** Đặt deck chính: string[] mã lá. */
  SetDeck: "setDeck",
  /** Báo đã xếp xong deck: boolean. */
  Ready: "ready",
  /** Trả lời câu hỏi trong trận: string[] id lựa chọn. */
  Answer: "answer",
  /** Gửi tin nhắn chat trong phòng: string. */
  Chat: "chat",
  /** Ván đã xong: cả phòng quay về phòng chờ để chơi ván mới. */
  BackToLobby: "backToLobby",
  /** Đầu hàng trong trận. */
  Surrender: "surrender",
  /** Chủ phòng thêm 1 máy vào ghế trống. */
  AddBot: "addBot",
  /** Chủ phòng bỏ 1 máy: string id của máy. */
  RemoveBot: "removeBot",
} as const;

/** Tin nhắn server -> client. */
export const ServerMsg = {
  Lobby: "lobby",
  Error: "error",
  /** Tin nhắn chat: ChatMessage. */
  Chat: "chat",
} as const;

export const CHAT_MAX_LENGTH = 200;

export interface ChatMessage {
  n: number;
  from: string;
  name: string;
  text: string;
}

/** Làm sạch tin nhắn chat: bỏ ký tự điều khiển, gộp khoảng trắng, cắt độ dài. Rỗng thì trả về null. */
export function cleanChat(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, CHAT_MAX_LENGTH);
  return text.length > 0 ? text : null;
}

export interface ErrorPayload {
  code: "not_host" | "not_enough_players" | "bad_nickname" | "wrong_phase" | "bad_pick" | "not_your_turn" | "bad_deck" | "bad_answer" | "room_full";
}

/** Làm sạch nickname: bỏ khoảng trắng thừa, cắt độ dài. Trả về null nếu rỗng. */
export function cleanNickname(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/\s+/g, " ").trim().slice(0, NICKNAME_MAX_LENGTH);
  return name.length > 0 ? name : null;
}

export * from "./cards/index.ts";
export * from "./draft.ts";
export * from "./duel.ts";
export * from "./packs.ts";
