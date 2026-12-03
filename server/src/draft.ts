// Luật draft, tách riêng khỏi Colyseus để kiểm thử dễ dàng.
// Ghế xếp theo chiều kim đồng hồ; "bên trái" = ghế kế tiếp theo chiều kim đồng hồ.
import {
  PICK_SIZE,
  openPacks,
  packSize,
  passRounds,
  type DraftPlayerView,
  type DraftSettings,
  type DraftView,
} from "@duel/shared";

export interface DraftSeat {
  id: string;
  nickname: string;
}

export type PickError = "wrong_phase" | "not_your_turn" | "bad_pick";

/** Xáo bài kiểu Fisher–Yates. */
export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Draft {
  readonly pools = new Map<string, string[]>();
  done = false;

  /** Bài còn trong cube, chưa chia. */
  private stock: string[];
  /** Số thứ tự vòng (Draft and Pass) hoặc gói (Open Pack), tính từ 1. */
  step = 0;
  readonly totalSteps: number;

  // Draft and Pass: mỗi người có hàng chờ các gói; gói đầu hàng là gói đang chọn.
  private readonly queues = new Map<string, string[][]>();
  private readonly deadlines = new Map<string, number | null>();

  // Open Pack: 1 gói ngửa giữa bàn, lần lượt từng người lấy.
  private center: string[] = [];
  private picker = 0;
  private packStarter = -1;
  private openDeadline: number | null = null;

  constructor(
    private readonly seats: DraftSeat[],
    private readonly settings: DraftSettings,
    cube: readonly string[],
    private readonly rng: () => number = Math.random,
    private readonly now: () => number = Date.now,
  ) {
    const n = seats.length;
    this.totalSteps = settings.mode === "pass" ? passRounds(n) : openPacks();
    const needed = packSize(n) * (settings.mode === "pass" ? n : 1) * this.totalSteps;
    if (needed > cube.length) throw new Error(`cube_too_small:${needed}>${cube.length}`);
    this.stock = shuffle(cube, rng);
    for (const s of seats) {
      this.pools.set(s.id, []);
      this.queues.set(s.id, []);
      this.deadlines.set(s.id, null);
    }
    this.nextStep();
  }

  private get n(): number {
    return this.seats.length;
  }

  private deal(): string[] {
    return this.stock.splice(0, packSize(this.n));
  }

  private ms(): number {
    return this.settings.pickSeconds * 1000;
  }

  /** Mở vòng mới (Draft and Pass) hoặc gói mới (Open Pack). */
  private nextStep(): void {
    if (this.step >= this.totalSteps) {
      this.done = true;
      this.openDeadline = null;
      for (const s of this.seats) this.deadlines.set(s.id, null);
      return;
    }
    this.step++;
    if (this.settings.mode === "pass") {
      for (const s of this.seats) {
        this.queues.set(s.id, [this.deal()]);
        this.deadlines.set(s.id, this.now() + this.ms());
      }
    } else {
      this.center = this.deal();
      this.packStarter = (this.packStarter + 1) % this.n;
      this.picker = this.packStarter;
      this.openDeadline = this.now() + this.ms();
    }
  }

  /** Vòng lẻ chuyền sang trái, vòng chẵn chuyền sang phải. */
  private neighbour(index: number): number {
    const dir = this.step % 2 === 1 ? 1 : -1;
    return (index + dir + this.n) % this.n;
  }

  /** Gói người này đang được chọn, hoặc null. */
  currentPack(id: string): string[] | null {
    if (this.done) return null;
    if (this.settings.mode === "open") return this.center;
    return this.queues.get(id)?.[0] ?? null;
  }

  canPick(id: string): boolean {
    if (this.done) return false;
    if (this.settings.mode === "open") return this.seats[this.picker]?.id === id;
    return (this.queues.get(id)?.length ?? 0) > 0;
  }

  pickCount(id: string): number {
    const pack = this.currentPack(id);
    return pack ? Math.min(PICK_SIZE, pack.length) : 0;
  }

  pick(id: string, cardIds: unknown): PickError | null {
    if (this.done) return "wrong_phase";
    if (!this.canPick(id)) return "not_your_turn";
    const pack = this.currentPack(id)!;
    const want = this.pickCount(id);
    if (!Array.isArray(cardIds) || cardIds.length !== want) return "bad_pick";
    const chosen = new Set(cardIds);
    if (chosen.size !== want || ![...chosen].every((c) => typeof c === "string" && pack.includes(c))) return "bad_pick";
    this.take(id, chosen as Set<string>);
    return null;
  }

  private take(id: string, chosen: Set<string>): void {
    this.pools.get(id)!.push(...chosen);
    const index = this.seats.findIndex((s) => s.id === id);
    if (this.settings.mode === "open") {
      this.center = this.center.filter((c) => !chosen.has(c));
      if (this.center.length === 0) return this.nextStep();
      this.picker = (this.picker + 1) % this.n;
      this.openDeadline = this.now() + this.ms();
      return;
    }
    const queue = this.queues.get(id)!;
    const rest = queue.shift()!.filter((c) => !chosen.has(c));
    this.deadlines.set(id, queue.length > 0 ? this.now() + this.ms() : null);
    if (rest.length > 0) {
      const next = this.seats[this.neighbour(index)].id;
      const nextQueue = this.queues.get(next)!;
      nextQueue.push(rest);
      if (nextQueue.length === 1) this.deadlines.set(next, this.now() + this.ms());
    }
    const roundOver = [...this.queues.values()].every((q) => q.length === 0);
    if (roundOver) this.nextStep();
  }

  /** Mốc hết giờ gần nhất, để phòng hẹn giờ. */
  nextDeadline(): number | null {
    if (this.done) return null;
    if (this.settings.mode === "open") return this.openDeadline;
    const ds = [...this.deadlines.values()].filter((d): d is number => d !== null);
    return ds.length ? Math.min(...ds) : null;
  }

  /** Ai hết giờ thì máy chọn ngẫu nhiên giúp. Trả về true nếu có thay đổi. */
  tick(): boolean {
    let changed = false;
    // Lặp vì một lần chọn hộ có thể làm lộ ra gói khác cũng đã hết giờ.
    for (let guard = 0; guard < 1000 && !this.done; guard++) {
      const t = this.now();
      let who: string | null = null;
      if (this.settings.mode === "open") {
        if (this.openDeadline !== null && this.openDeadline <= t) who = this.seats[this.picker].id;
      } else {
        for (const [id, d] of this.deadlines) if (d !== null && d <= t) who = id;
      }
      if (!who) break;
      this.autoPick(who);
      changed = true;
    }
    return changed;
  }

  /** Chọn ngẫu nhiên số lá còn thiếu (khi hết giờ hoặc người chơi đã rời phòng). */
  autoPick(id: string): void {
    if (!this.canPick(id)) return;
    const pack = this.currentPack(id)!;
    const chosen = new Set(shuffle(pack, this.rng).slice(0, this.pickCount(id)));
    this.take(id, chosen);
  }

  viewFor(id: string): DraftView {
    const open = this.settings.mode === "open";
    const players: DraftPlayerView[] = this.seats.map((s, i) => ({
      id: s.id,
      nickname: s.nickname,
      seat: i,
      poolSize: this.pools.get(s.id)!.length,
      waiting: open ? 0 : this.queues.get(s.id)!.length,
      picking: open ? !this.done && this.picker === i : false,
    }));
    const pack = this.currentPack(id);
    return {
      mode: this.settings.mode,
      step: this.step,
      totalSteps: this.totalSteps,
      pack: pack ? [...pack] : null,
      canPick: this.canPick(id),
      pickCount: this.pickCount(id),
      deadline: open ? this.openDeadline : (this.deadlines.get(id) ?? null),
      pool: [...(this.pools.get(id) ?? [])],
      players,
    };
  }
}
