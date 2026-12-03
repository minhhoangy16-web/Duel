// Kiểu dữ liệu và con số cho phần draft và xếp deck.

export type DraftMode = "pass" | "open";

export interface DraftSettings {
  /** "pass" = Draft and Pass, "open" = Open Pack. */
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

/** Gói có 5 × số người lá. */
export const packSize = (players: number) => PICK_SIZE * players;
/** Draft and Pass: số vòng gói để mỗi người có ít nhất 40 lá (4 người: 2 vòng, 3 người: 3 vòng, 2 người: 4 vòng). */
export const passRounds = (players: number) => Math.ceil(POOL_TARGET / packSize(players));
/** Open Pack: mỗi gói cho mỗi người 5 lá, nên cần 8 gói. */
export const openPacks = () => Math.ceil(POOL_TARGET / PICK_SIZE);

export function cleanSettings(raw: unknown, current: DraftSettings): DraftSettings {
  const r = (raw ?? {}) as Partial<DraftSettings>;
  return {
    mode: r.mode === "pass" || r.mode === "open" ? r.mode : current.mode,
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
  /** Open Pack: tới lượt người này. */
  picking: boolean;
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
