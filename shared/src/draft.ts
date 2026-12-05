// Kiểu dữ liệu và con số cho phần draft và xếp deck.
import type { PackPhaseView } from "./packs.ts";

export type DraftMode = "pass" | "open" | "sealed" | "tower" | "auction";
export const DRAFT_MODES: readonly DraftMode[] = ["pass", "open", "sealed", "tower", "auction"];

export interface DraftSettings {
  /**
   * "pass" = Draft and Pass, "open" = Open Pack, "sealed" = Sealed (nhận sẵn bài),
   * "tower" = Tower Draft (chồng bài chung), "auction" = Auction Draft (đấu giá).
   */
  mode: DraftMode;
  /** Draft xong, mỗi người đưa toàn bộ bài đã chọn cho người bên trái. */
  backDraft: boolean;
  /** Số giây cho mỗi lần chọn 5 lá. */
  pickSeconds: number;
}

export const DEFAULT_DRAFT_SETTINGS: DraftSettings = { mode: "pass", backDraft: false, pickSeconds: 120 };
export const PICK_SECONDS_OPTIONS = [60, 120, 180] as const;
/** Mỗi lần chọn 5 lá. */
export const PICK_SIZE = 5;
/** Mỗi người cần ít nhất ngần này lá sau draft. */
export const POOL_TARGET = 40;
/** Deck chính đúng 30 lá. */
export const DECK_SIZE = 30;
/**
 * Số lá deck chính cần có: 30, hoặc ít hơn nếu người chơi không có đủ lá thường
 * (vd. lấy quá nhiều Fusion) — khi đó dùng hết số lá thường đang có.
 */
export const deckTarget = (poolSize: number) => Math.max(1, Math.min(DECK_SIZE, poolSize));

/** Gói có 5 × số người lá. */
export const packSize = (players: number) => PICK_SIZE * players;
/** Draft and Pass: số vòng gói để mỗi người có ít nhất 40 lá (4 người: 2 vòng, 3 người: 3 vòng, 2 người: 4 vòng). */
export const passRounds = (players: number) => Math.ceil(POOL_TARGET / packSize(players));
/** Open Pack: mỗi gói cho mỗi người 5 lá, nên cần 8 gói. */
export const openPacks = () => Math.ceil(POOL_TARGET / PICK_SIZE);

/** Sealed: mỗi người nhận sẵn ngần này lá (tối đa 60, và không quá số lá cube chia đều). */
export const sealedSize = (players: number, cubeSize: number) => Math.min(60, Math.floor(cubeSize / players));

/** Tower Draft: mỗi lượt xem 6 lá trên cùng của chồng bài chung, lấy 2; 4 lá còn lại xuống đáy chồng. */
export const TOWER_VIEW = 6;
export const TOWER_TAKE = 2;
/** Chồng bài có 40 lá cho mỗi người. */
export const towerSize = (players: number) => POOL_TARGET * players;
/** Tower và Auction có nhiều lượt ngắn, nên mỗi lượt có thời gian cố định. */
export const QUICK_SECONDS = 30;

/** Auction Draft: mỗi lô 5 lá, mỗi người có 100 điểm, ai cũng nhận đúng 8 lô (40 lá). */
export const AUCTION_LOT = 5;
export const AUCTION_BUDGET = 100;
export const auctionLotsEach = () => Math.ceil(POOL_TARGET / AUCTION_LOT);

export function cleanSettings(raw: unknown, current: DraftSettings): DraftSettings {
  const r = (raw ?? {}) as Partial<DraftSettings>;
  return {
    mode: DRAFT_MODES.includes(r.mode as DraftMode) ? (r.mode as DraftMode) : current.mode,
    backDraft: typeof r.backDraft === "boolean" ? r.backDraft : current.backDraft,
    pickSeconds: PICK_SECONDS_OPTIONS.includes(r.pickSeconds as 60) ? (r.pickSeconds as number) : current.pickSeconds,
  };
}

export interface DraftPlayerView {
  id: string;
  nickname: string;
  seat: number;
  poolSize: number;
  /** Draft and Pass: số gói đang chờ người này chọn. */
  waiting: number;
  /** Open Pack / Tower: tới lượt người này. */
  picking: boolean;
  /** Auction: điểm còn lại. */
  points?: number;
  /** Auction: đã đặt giá cho lô hiện tại chưa. */
  bid?: boolean;
  /** Auction: đã đủ lô, không đấu giá nữa. */
  full?: boolean;
  /** Màn mở pack: đang chọn, đang xé, hay đã xong. */
  packs?: "choosing" | "opening" | "ready";
}

/** Kết quả lô đấu giá vừa xong. */
export interface AuctionResult {
  winner: string;
  price: number;
  lot: string[];
  /** Giá của từng người (id → điểm), lộ ra sau khi chốt. */
  bids: Record<string, number>;
}

export interface DraftView {
  mode: DraftMode;
  /** Draft and Pass: vòng hiện tại / tổng số vòng. Open Pack: gói hiện tại / tổng số gói. */
  step: number;
  totalSteps: number;
  /** Các lá bạn đang thấy để chọn (null nếu đang chờ). */
  pack: string[] | null;
  /** Bạn được chọn ngay bây giờ. */
  canPick: boolean;
  /** Số lá phải chọn lần này. */
  pickCount: number;
  /** Hết giờ lúc nào (mốc thời gian ms), cho lần chọn của bạn hoặc của người đang tới lượt. */
  deadline: number | null;
  /** Bài bạn đã chọn. */
  pool: string[];
  players: DraftPlayerView[];
  /** Tower: số lá còn trong chồng. */
  towerLeft?: number;
  /** Màn chọn và xé pack trước khi draft. */
  packs?: PackPhaseView;
  /** Auction: thông tin đấu giá. */
  auction?: {
    /** Điểm bạn còn. */
    points: number;
    /** Giá bạn đã đặt cho lô này (null nếu chưa). */
    myBid: number | null;
    /** Lô vừa chốt. */
    last: AuctionResult | null;
  };
}

export interface DeckPlayerView {
  id: string;
  nickname: string;
  ready: boolean;
}

export interface DeckView {
  /** Toàn bộ bài bạn dùng để xếp deck (không gồm Fusion). */
  pool: string[];
  /** Quái Fusion: tự vào Extra Deck. */
  extra: string[];
  /** Deck chính bạn đang chọn. */
  deck: string[];
  ready: boolean;
  /** Back Draft: tên người đã chọn bộ bài bạn nhận. */
  draftedBy: string | null;
  players: DeckPlayerView[];
}
