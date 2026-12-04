// Xếp deck sau draft: chọn đúng 30 lá làm deck chính (ít hơn nếu không đủ lá thường), Fusion tự vào Extra Deck.
import { CARD_BY_ID, DECK_SIZE, deckTarget, type DeckView } from "@duel/shared";
import type { DraftSeat } from "./draft.ts";

interface Builder {
  seat: DraftSeat;
  pool: string[]; // không gồm Fusion
  extra: string[];
  deck: string[];
  ready: boolean;
  draftedBy: string | null;
}

const isFusion = (id: string) => CARD_BY_ID.get(id)?.type === "fusion";

export class DeckBuild {
  private readonly builders = new Map<string, Builder>();
  private readonly order: string[];

  /**
   * pools: bài mỗi người đã draft, theo thứ tự ghế.
   * backDraft: mỗi người đưa toàn bộ bài cho người bên trái (ghế kế tiếp).
   */
  constructor(seats: DraftSeat[], pools: Map<string, string[]>, backDraft: boolean) {
    this.order = seats.map((s) => s.id);
    seats.forEach((seat, i) => {
      const from = backDraft ? seats[(i - 1 + seats.length) % seats.length] : seat;
      const cards = pools.get(from.id) ?? [];
      this.builders.set(seat.id, {
        seat,
        pool: cards.filter((c) => !isFusion(c)),
        extra: cards.filter(isFusion),
        deck: [],
        ready: false,
        draftedBy: backDraft ? from.nickname : null,
      });
    });
  }

  setDeck(id: string, cardIds: unknown): "bad_deck" | "wrong_phase" | null {
    const b = this.builders.get(id);
    if (!b) return "wrong_phase";
    if (!Array.isArray(cardIds) || cardIds.length > DECK_SIZE) return "bad_deck";
    const unique = new Set(cardIds);
    if (unique.size !== cardIds.length || ![...unique].every((c) => typeof c === "string" && b.pool.includes(c))) return "bad_deck";
    b.deck = [...unique] as string[];
    if (b.deck.length !== deckTarget(b.pool.length)) b.ready = false;
    return null;
  }

  setReady(id: string, ready: unknown): "bad_deck" | "wrong_phase" | null {
    const b = this.builders.get(id);
    if (!b) return "wrong_phase";
    if (ready === true && b.deck.length !== deckTarget(b.pool.length)) return "bad_deck";
    b.ready = ready === true;
    return null;
  }

  /** Mọi người (trừ người đã rời hẳn) đều sẵn sàng. */
  allReady(gone: (id: string) => boolean): boolean {
    return [...this.builders.values()].every((b) => b.ready || gone(b.seat.id));
  }

  deckOf(id: string): { deck: string[]; extra: string[] } | null {
    const b = this.builders.get(id);
    return b ? { deck: [...b.deck], extra: [...b.extra] } : null;
  }

  viewFor(id: string): DeckView | undefined {
    const b = this.builders.get(id);
    if (!b) return undefined;
    return {
      pool: [...b.pool],
      extra: [...b.extra],
      deck: [...b.deck],
      ready: b.ready,
      draftedBy: b.draftedBy,
      players: this.order.map((pid) => {
        const o = this.builders.get(pid)!;
        return { id: pid, nickname: o.seat.nickname, ready: o.ready };
      }),
    };
  }
}
