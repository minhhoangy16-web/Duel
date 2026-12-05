// Kiểu dữ liệu cho trận đấu: những gì máy chủ gửi cho từng người chơi.
import type { Ability, Attribute } from "./cards/types.ts";

export type Phase = "draw" | "standby" | "main1" | "battle" | "main2" | "end";

export const STARTING_LP = 8000;
export const STARTING_HAND = 5;
export const HAND_LIMIT = 6;
export const MONSTER_ZONES = 3;
export const ST_ZONES = 3;
/**
 * Lượt chơi không giới hạn thời gian. Chỉ các câu hỏi giữa chừng mới có đồng hồ,
 * và đồng hồ đếm lại từ đầu mỗi lần có câu hỏi mới (để ván không bị kẹt khi ai đó bỏ đi).
 */
/** Thời gian mỗi lần hỏi phản ứng (ms). */
export const RESPOND_MS = 20_000;
/** Thời gian cho các lựa chọn khác giữa lúc chạy hiệu ứng, vd. chọn lá để tìm (ms). */
export const CHOOSE_MS = 60_000;

/** Một lá bài trên bàn hoặc trên tay, như người xem được thấy. */
export interface CardView {
  uid: string;
  /** null nếu người xem không được biết lá này là gì (úp, trên tay người khác). */
  cardId: string | null;
  owner: string;
  faceUp: boolean;
  position?: "atk" | "def";
  atk?: number;
  def?: number;
  abilities?: Ability[];
  /** Token: không có trong danh sách bài. */
  token?: { name: string; attribute: Attribute; level: number };
  /** Lá Equip: uid của quái được trang bị. */
  equippedTo?: string;
}

export interface DuelPlayerView {
  id: string;
  nickname: string;
  seat: number;
  lp: number;
  handCount: number;
  deckCount: number;
  extraCount: number;
  /** Chỉ có với chính bạn. */
  hand?: CardView[];
  extra?: CardView[];
  monsters: (CardView | null)[];
  spellTraps: (CardView | null)[];
  gy: CardView[];
  banished: CardView[];
  eliminated: boolean;
  /** id người đối diện. */
  opposite: string | null;
  connected: boolean;
}

/** Lý do của một lần hỏi, để trang web hiện chữ phù hợp. */
export type ReasonKey =
  | "main"
  | "battle"
  | "respond"
  | "tribute"
  | "target"
  | "chooseOpp"
  | "discard"
  | "endDiscard"
  | "search"
  | "recover"
  | "summonCard"
  | "position"
  | "fusionMonster"
  | "fusionMaterial"
  | "attackTarget"
  | "optional"
  | "equipTarget"
  | "zone"
  | "lookTop" // chọn 1 lá trong mấy lá trên cùng deck
  | "handDiscard" // chọn 1 lá trên tay đối thủ để họ bỏ
  | "upkeep"; // trả LP để giữ lá Duy trì

export interface Reason {
  key: ReasonKey;
  /** Lá đang dùng hiệu ứng. */
  cardId?: string;
  n?: number;
}

export type OptionAct =
  | "summon" // Triệu hồi Thường
  | "specialSummon" // tự Triệu hồi Đặc biệt từ tay
  | "set" // set quái
  | "flipSummon"
  | "position"
  | "activate"
  | "setST"
  | "toBattle"
  | "toMain2"
  | "endTurn"
  | "attack"
  | "pass"
  | "card"
  | "player"
  | "direct"
  | "yes"
  | "no"
  | "atk"
  | "def";

export interface PromptOption {
  id: string;
  act: OptionAct;
  uid?: string;
  /** Lá bài (chỉ gửi cho người được hỏi). */
  cardId?: string;
  player?: string;
  /** Số hiệu ứng trên lá (activate). */
  effect?: number;
}

export interface PromptView {
  player: string;
  reason: Reason;
  /** Chỉ người được hỏi mới nhận các lựa chọn. */
  options?: PromptOption[];
  min: number;
  max: number;
  deadline: number | null;
}

export interface ChainLinkView {
  cardId: string;
  uid: string;
  controller: string;
}

/** Nhật ký trận: khóa + tham số, trang web tự dịch. */
export interface LogEntry {
  n: number;
  key: string;
  player?: string;
  cardId?: string;
  target?: string;
  value?: number;
  /** Lá liên quan trên bàn (để trang web chạy hiệu ứng hình). */
  uid?: string;
  /** Lá bị tấn công. */
  tuid?: string;
}

export interface DuelView {
  players: DuelPlayerView[];
  turn: number;
  turnPlayer: string;
  phase: Phase;
  turnDeadline: number | null;
  prompt: PromptView | null;
  chain: ChainLinkView[];
  /** Đòn tấn công đang diễn ra. */
  attack: { attacker: string; player: string; target: string | null } | null;
  log: LogEntry[];
  winner: string | null;
  /** Trận hòa (người cuối cùng cùng về 0 LP). */
  draw: boolean;
  over: boolean;
}

/** Câu trả lời: danh sách id lựa chọn. */
export type DuelAnswer = string[];
