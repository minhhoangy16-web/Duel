// Mở pack đầu draft: mỗi người thấy Y pack (5 lá, úp), chọn X pack để xé.
// Bài trong các pack đã chọn là phần bài người đó góp vào draft.
import { CARD_BY_ID } from "./cards/index.ts";
import type { Game } from "./cards/types.ts";
import { POOL_TARGET, openPacks, packSize, passRounds, type DraftMode } from "./draft.ts";

/** Mỗi pack có 5 lá. */
export const BOOSTER_SIZE = 5;
/** Số pack dư ra để có cái mà chọn (nếu cube đủ bài). */
export const BOOSTER_EXTRA = 3;
/** Thời gian chọn pack, và thời gian tối đa để xem hiệu ứng xé pack. */
export const PACK_CHOOSE_SECONDS = 60;
export const PACK_REVEAL_SECONDS = 45;

/** Open Pack có pack: mỗi người mở cùng số gói giữa bàn (4 người: 8 gói, 3 người: 9, 2 người: 8). */
export const openPacksWithBoosters = (players: number) => Math.ceil(openPacks() / players) * players;

/** Mỗi người góp bao nhiêu lá vào draft. */
export function contribution(mode: DraftMode, players: number, cubeSize: number): number {
  if (mode === "pass") return passRounds(players) * packSize(players);
  if (mode === "open") return (openPacksWithBoosters(players) / players) * packSize(players);
  if (mode === "sealed") {
    // Sealed giữ luôn bài mở được: tối đa 60 lá, chừa vài pack dư để chọn.
    const fit = Math.floor(cubeSize / players / BOOSTER_SIZE) - 2;
    return Math.max(POOL_TARGET / BOOSTER_SIZE, Math.min(12, fit)) * BOOSTER_SIZE;
  }
  return POOL_TARGET; // Tower, Auction: 40 lá mỗi người, gộp chung.
}

/** X = số pack phải chọn, Y = số pack được xem. */
export function packPlan(mode: DraftMode, players: number, cubeSize: number): { take: number; offer: number } {
  const take = Math.ceil(contribution(mode, players, cubeSize) / BOOSTER_SIZE);
  const fit = Math.floor(cubeSize / players / BOOSTER_SIZE);
  return { take, offer: Math.max(take, Math.min(take + BOOSTER_EXTRA, fit)) };
}

/**
 * Lá "xịn" làm pack phát sáng:
 * - quái (kể cả Fusion) cấp 8 trở lên,
 * - Spell/Trap phá hủy TẤT CẢ quái hoặc Spell/Trap (kiểu Raigeki, Harpie's Feather Duster),
 * - rút từ 2 lá trở lên, hoặc Triệu hồi Đặc biệt từ 2 quái trở lên cùng lúc.
 */
export function isHotCard(id: string): boolean {
  const c = CARD_BY_ID.get(id);
  if (!c) return false;
  if (c.type === "monster" || c.type === "fusion") return c.level >= 8;
  return walk(c.effects);
}

/** Tìm trong mọi hành động (kể cả hành động lồng nhau) xem có hành động "xịn" không. */
function walk(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(walk);
  if (!node || typeof node !== "object") return false;
  const o = node as Record<string, unknown>;
  const target = o.target as { count?: unknown } | undefined;
  if (o.do === "destroy" && target?.count === "all") return true;
  if (o.do === "draw" && typeof o.n === "number" && o.n >= 2) return true;
  if (o.do === "specialSummon" && typeof o.count === "number" && o.count >= 2) return true;
  return Object.values(o).some(walk);
}

/** normal = thường, gold = có 1 lá xịn, rainbow = có từ 2 lá xịn hoặc quái cấp 10. */
export type PackTier = "normal" | "gold" | "rainbow";

export function packTier(cards: readonly string[]): PackTier {
  const hot = cards.filter(isHotCard);
  const top = cards.some((id) => {
    const c = CARD_BY_ID.get(id);
    return !!c && (c.type === "monster" || c.type === "fusion") && c.level >= 10;
  });
  return hot.length >= 2 || top ? "rainbow" : hot.length === 1 ? "gold" : "normal";
}

/** Các game có nhân vật trong pack (để chọn art bao pack). */
export function packGames(cards: readonly string[]): Game[] {
  const games = new Set<Game>();
  for (const id of cards) {
    const c = CARD_BY_ID.get(id);
    if (c && (c.type === "monster" || c.type === "fusion")) games.add(c.game);
  }
  return [...games];
}

/** Pack đang úp: chỉ thấy art và độ sáng. */
export interface PackOffer {
  id: string;
  /** Game của art bao pack (null: pack không có quái nào). */
  game: Game | null;
  tier: PackTier;
}

/** Pack đã xé: thấy cả bài. */
export interface OpenedPack extends PackOffer {
  cards: string[];
}

export interface PackPhaseView {
  /** Phải chọn đúng ngần này pack. */
  take: number;
  offers: PackOffer[];
  /** Các pack bạn đã chọn (null nếu chưa chọn). */
  chosen: string[] | null;
  /** Pack của bạn sau khi xé, theo thứ tự đã chọn. */
  opened: OpenedPack[] | null;
  /** Bạn đã xem xong hiệu ứng mở pack. */
  done: boolean;
}
