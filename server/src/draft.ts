// Luật draft, tách riêng khỏi Colyseus để kiểm thử dễ dàng.
// Ghế xếp theo chiều kim đồng hồ; "bên trái" = ghế kế tiếp theo chiều kim đồng hồ.
//
// Các kiểu draft:
// - Draft and Pass: mỗi người mở 1 gói, chọn 5 lá rồi chuyền phần còn lại.
// - Open Pack: 1 gói ngửa giữa bàn, lần lượt từng người lấy 5 lá.
// - Sealed: mỗi người nhận sẵn một bộ bài, không cần chọn.
// - Tower: một chồng bài chung; tới lượt thì xem 6 lá trên cùng, lấy 2, 4 lá còn lại xuống đáy chồng.
// - Auction: mỗi lô 5 lá; mọi người đặt giá kín cùng lúc, ai trả cao nhất lấy lô và trừ điểm.
import {
  AUCTION_BUDGET,
  AUCTION_LOT,
  PICK_SIZE,
  QUICK_SECONDS,
  TOWER_TAKE,
  TOWER_VIEW,
  auctionLotsEach,
  openPacks,
  packSize,
  passRounds,
  sealedSize,
  towerSize,
  type AuctionResult,
  type DraftPlayerView,
  type DraftSettings,
  type DraftView,
  BOOSTER_SIZE,
  PACK_CHOOSE_SECONDS,
  PACK_REVEAL_SECONDS,
  openPacksWithBoosters,
  packGames,
  packPlan,
  packTier,
  type OpenedPack,
} from "@duel/shared";

export interface DraftSeat {
  id: string;
  nickname: string;
}

export type PickError = "wrong_phase" | "not_your_turn" | "bad_pick";

export interface DraftOptions {
  /** Có màn chọn X pack trong Y pack và xé pack trước khi draft. */
  packs?: boolean;
}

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

  /** Bài còn trong cube, chưa chia. Với Tower, đây chính là chồng bài chung. */
  private stock: string[];
  /** Vòng (Draft and Pass), gói (Open Pack), lượt (Tower) hoặc lô (Auction), tính từ 1. */
  step = 0;
  readonly totalSteps: number;

  // Draft and Pass: mỗi người có hàng chờ các gói; gói đầu hàng là gói đang chọn.
  private readonly queues = new Map<string, string[][]>();
  private readonly deadlines = new Map<string, number | null>();

  // Open Pack / Tower / Auction: lá đang bày giữa bàn và người tới lượt.
  private center: string[] = [];
  private picker = 0;
  private packStarter = -1;
  private openDeadline: number | null = null;

  // Auction.
  private readonly points = new Map<string, number>();
  private readonly lotsWon = new Map<string, number>();
  private readonly bids = new Map<string, number>();
  private lastResult: AuctionResult | null = null;

  // Màn mở pack (trước khi draft).
  /** "packs" = đang chọn / xé pack, "draft" = đang draft. */
  stage: "packs" | "draft" = "draft";
  private packCount = 0;
  private readonly offers = new Map<string, OpenedPack[]>();
  private readonly chosen = new Map<string, string[]>();
  private readonly opened = new Set<string>();
  private packDeadline: number | null = null;
  /** Pass / Open: bài mỗi người góp từ pack đã xé, chia dần thành gói. */
  private own: Map<string, string[]> | null = null;

  constructor(
    private readonly seats: DraftSeat[],
    private readonly settings: DraftSettings,
    cube: readonly string[],
    private readonly rng: () => number = Math.random,
    private readonly now: () => number = Date.now,
    options: DraftOptions = {},
  ) {
    const n = seats.length;
    const mode = settings.mode;
    let needed: number;
    if (mode === "pass") {
      this.totalSteps = passRounds(n);
      needed = packSize(n) * n * this.totalSteps;
    } else if (mode === "open") {
      this.totalSteps = openPacks();
      needed = packSize(n) * this.totalSteps;
    } else if (mode === "sealed") {
      this.totalSteps = 1;
      needed = sealedSize(n, cube.length) * n;
    } else if (mode === "tower") {
      this.totalSteps = towerSize(n) / TOWER_TAKE;
      needed = towerSize(n);
    } else {
      this.totalSteps = auctionLotsEach() * n;
      needed = this.totalSteps * AUCTION_LOT;
    }
    if (options.packs) {
      const plan = packPlan(mode, n, cube.length);
      this.packCount = plan.take;
      needed = plan.offer * BOOSTER_SIZE * n;
      if (mode === "open") this.totalSteps = openPacksWithBoosters(n);
    }
    if (needed > cube.length) throw new Error(`cube_too_small:${needed}>${cube.length}`);
    this.stock = shuffle(cube, rng);
    for (const s of seats) {
      this.pools.set(s.id, []);
      this.queues.set(s.id, []);
      this.deadlines.set(s.id, null);
      this.points.set(s.id, AUCTION_BUDGET);
      this.lotsWon.set(s.id, 0);
    }
    if (mode === "sealed" && !options.packs) {
      const size = sealedSize(n, cube.length);
      for (const s of seats) this.pools.get(s.id)!.push(...this.stock.splice(0, size));
      this.step = 1;
      this.done = true;
      return;
    }
    if (options.packs) {
      this.dealPacks();
      return;
    }
    if (mode === "tower") this.stock = this.stock.slice(0, needed);
    this.nextStep();
  }


  private get n(): number {
    return this.seats.length;
  }

  private get mode() {
    return this.settings.mode;
  }

  private deal(size = packSize(this.n)): string[] {
    return this.stock.splice(0, size);
  }

  private ms(): number {
    return (this.mode === "tower" || this.mode === "auction" ? QUICK_SECONDS : this.settings.pickSeconds) * 1000;
  }

  private finish(): void {
    this.done = true;
    this.center = [];
    this.openDeadline = null;
    for (const s of this.seats) this.deadlines.set(s.id, null);
  }

  /** Mở vòng / gói / lượt / lô mới. */
  private nextStep(): void {
    if (this.step >= this.totalSteps) return this.finish();
    if (this.mode === "tower") {
      if (this.stock.length === 0) return this.finish();
      this.step++;
      this.picker = this.step === 1 ? 0 : (this.picker + 1) % this.n;
      this.center = this.stock.slice(0, TOWER_VIEW);
      this.openDeadline = this.now() + this.ms();
      return;
    }
    if (this.mode === "auction") {
      const bidders = this.bidders();
      if (bidders.length === 0) return this.finish();
      this.step++;
      this.center = this.deal(AUCTION_LOT);
      this.bids.clear();
      // Chỉ còn 1 người thiếu lô: nhận luôn, không cần đấu giá.
      if (bidders.length === 1) {
        this.award(bidders[0], 0, { [bidders[0]]: 0 });
        return this.nextStep();
      }
      this.openDeadline = this.now() + this.ms();
      return;
    }
    this.step++;
    if (this.mode === "pass") {
      for (const s of this.seats) {
        this.queues.set(s.id, [this.own ? this.own.get(s.id)!.splice(0, packSize(this.n)) : this.deal()]);
        this.deadlines.set(s.id, this.now() + this.ms());
      }
    } else {
      this.packStarter = (this.packStarter + 1) % this.n;
      // Có pack: người mở gói giữa bàn dùng bài từ pack của chính họ.
      this.center = this.own ? this.own.get(this.seats[this.packStarter].id)!.splice(0, packSize(this.n)) : this.deal();
      this.picker = this.packStarter;
      this.openDeadline = this.now() + this.ms();
    }
  }

  /** Vòng lẻ chuyền sang trái, vòng chẵn chuyền sang phải. */
  private neighbour(index: number): number {
    const dir = this.step % 2 === 1 ? 1 : -1;
    return (index + dir + this.n) % this.n;
  }

  // ---------- Mở pack ----------

  /** Chia cho mỗi người Y pack 5 lá. */
  private dealPacks(): void {
    const { offer } = packPlan(this.mode, this.n, this.stock.length);
    this.stage = "packs";
    this.seats.forEach((s, i) => {
      const packs: OpenedPack[] = [];
      for (let k = 0; k < offer; k++) {
        const cards = this.deal(BOOSTER_SIZE);
        const games = packGames(cards);
        const game = games.length ? games[Math.floor(this.rng() * games.length)] : null;
        packs.push({ id: `k${i}-${k}-${Math.floor(this.rng() * 1e6)}`, game, tier: packTier(cards), cards });
      }
      this.offers.set(s.id, packs);
    });
    this.packDeadline = this.now() + PACK_CHOOSE_SECONDS * 1000;
  }

  /** Số pack phải chọn. */
  get packTake(): number {
    return this.packCount;
  }

  /** Các pack người này được chọn (máy dùng để xem bài bên trong). */
  packOffers(id: string): readonly OpenedPack[] {
    return this.offers.get(id) ?? [];
  }

  canChoosePacks(id: string): boolean {
    return !this.done && this.stage === "packs" && this.offers.has(id) && !this.chosen.has(id);
  }

  choosePacks(id: string, packIds: unknown): PickError | null {
    if (this.done || this.stage !== "packs") return "wrong_phase";
    if (!this.canChoosePacks(id)) return "not_your_turn";
    const offers = this.offers.get(id)!;
    if (!Array.isArray(packIds) || packIds.length !== this.packCount) return "bad_pick";
    const set = new Set(packIds);
    if (set.size !== this.packCount || ![...set].every((p) => offers.some((o) => o.id === p))) return "bad_pick";
    this.chosen.set(id, [...set] as string[]);
    // Mọi người chọn xong: còn một lúc để xem hiệu ứng xé pack.
    if (this.seats.every((s) => this.chosen.has(s.id))) this.packDeadline = this.now() + PACK_REVEAL_SECONDS * 1000;
    return null;
  }

  /** Người chơi xem xong hiệu ứng xé pack. */
  packsOpened(id: string): PickError | null {
    if (this.done || this.stage !== "packs") return "wrong_phase";
    if (!this.chosen.has(id)) return "not_your_turn";
    this.opened.add(id);
    if (this.seats.every((s) => this.opened.has(s.id))) this.beginDraft();
    return null;
  }

  private autoChoosePacks(id: string): void {
    const ids = shuffle(this.offers.get(id)!, this.rng)
      .slice(0, this.packCount)
      .map((p) => p.id);
    this.choosePacks(id, ids);
  }

  private chosenPacks(id: string): OpenedPack[] {
    const offers = this.offers.get(id) ?? [];
    return (this.chosen.get(id) ?? []).map((p) => offers.find((o) => o.id === p)!);
  }

  /** Hết màn mở pack: bài trong pack đã xé thành bài để draft. */
  private beginDraft(): void {
    this.stage = "draft";
    this.packDeadline = null;
    const mine = new Map(this.seats.map((s) => [s.id, this.chosenPacks(s.id).flatMap((p) => p.cards)]));
    if (this.mode === "sealed") {
      for (const s of this.seats) this.pools.get(s.id)!.push(...mine.get(s.id)!);
      this.step = 1;
      return this.finish();
    }
    if (this.mode === "pass" || this.mode === "open") this.own = mine;
    else this.stock = shuffle([...mine.values()].flat(), this.rng);
    this.nextStep();
  }

  // ---------- Auction ----------

  /** Những người còn thiếu lô. */
  private bidders(): string[] {
    return this.seats.filter((s) => this.lotsWon.get(s.id)! < auctionLotsEach()).map((s) => s.id);
  }

  /** Người này đang được đặt giá cho lô hiện tại. */
  canBid(id: string): boolean {
    return !this.done && this.stage === "draft" && this.mode === "auction" && this.bidders().includes(id) && !this.bids.has(id);
  }

  pointsOf(id: string): number {
    return this.points.get(id) ?? 0;
  }

  /** Số lô người này còn phải nhận. */
  lotsNeeded(id: string): number {
    return auctionLotsEach() - (this.lotsWon.get(id) ?? 0);
  }

  /** Lô đang đấu giá. */
  currentLot(): string[] {
    return this.mode === "auction" && !this.done && this.stage === "draft" ? this.center : [];
  }

  bid(id: string, amount: unknown): PickError | null {
    if (this.done || this.stage !== "draft" || this.mode !== "auction") return "wrong_phase";
    if (!this.canBid(id)) return "not_your_turn";
    if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0 || amount > this.pointsOf(id)) return "bad_pick";
    this.bids.set(id, amount);
    if (this.bidders().every((b) => this.bids.has(b))) this.resolveLot();
    return null;
  }

  /** Chốt lô: giá cao nhất thắng; bằng giá thì người có ít lô hơn, rồi bốc thăm. */
  private resolveLot(): void {
    const bidders = this.bidders();
    for (const b of bidders) if (!this.bids.has(b)) this.bids.set(b, 0);
    const ranked = shuffle(bidders, this.rng).sort(
      (a, b) => this.bids.get(b)! - this.bids.get(a)! || this.lotsWon.get(a)! - this.lotsWon.get(b)!,
    );
    const winner = ranked[0];
    this.award(winner, this.bids.get(winner)!, Object.fromEntries(bidders.map((b) => [b, this.bids.get(b)!])));
    this.nextStep();
  }

  private award(winner: string, price: number, bids: Record<string, number>): void {
    const lot = this.center;
    this.pools.get(winner)!.push(...lot);
    this.points.set(winner, this.pointsOf(winner) - price);
    this.lotsWon.set(winner, this.lotsWon.get(winner)! + 1);
    this.lastResult = { winner, price, lot: [...lot], bids };
    this.center = [];
    this.bids.clear();
  }

  // ---------- Chọn lá (Pass / Open / Tower) ----------

  /** Các lá người này đang thấy để chọn, hoặc null. */
  currentPack(id: string): string[] | null {
    if (this.done || this.stage !== "draft") return null;
    if (this.mode === "open" || this.mode === "tower" || this.mode === "auction") return this.center;
    return this.queues.get(id)?.[0] ?? null;
  }

  canPick(id: string): boolean {
    if (this.done || this.stage !== "draft" || this.mode === "auction") return false;
    if (this.mode === "open" || this.mode === "tower") return this.seats[this.picker]?.id === id;
    return (this.queues.get(id)?.length ?? 0) > 0;
  }

  pickCount(id: string): number {
    if (this.mode === "auction") return 0;
    const pack = this.currentPack(id);
    return pack ? Math.min(this.mode === "tower" ? TOWER_TAKE : PICK_SIZE, pack.length) : 0;
  }

  pick(id: string, cardIds: unknown): PickError | null {
    if (this.done || this.stage !== "draft" || this.mode === "auction") return "wrong_phase";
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
    if (this.mode === "tower") {
      // Lấy 2 lá; các lá đã xem còn lại xuống đáy chồng.
      const seen = this.stock.splice(0, this.center.length);
      this.stock.push(...seen.filter((c) => !chosen.has(c)));
      return this.nextStep();
    }
    if (this.mode === "open") {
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
    if (this.stage === "packs") return this.packDeadline;
    if (this.mode !== "pass") return this.openDeadline;
    const ds = [...this.deadlines.values()].filter((d): d is number => d !== null);
    return ds.length ? Math.min(...ds) : null;
  }

  /** Ai hết giờ thì máy chọn ngẫu nhiên giúp (Auction: ai chưa đặt giá coi như trả 0). Trả về true nếu có thay đổi. */
  tick(): boolean {
    let changed = false;
    // Lặp vì một lần chọn hộ có thể làm lộ ra gói khác cũng đã hết giờ.
    for (let guard = 0; guard < 1000 && !this.done; guard++) {
      const t = this.now();
      if (this.stage === "packs") {
        if (this.packDeadline === null || this.packDeadline > t) break;
        const late = this.seats.filter((s) => !this.chosen.has(s.id));
        // Hết giờ chọn: chọn ngẫu nhiên giúp. Hết giờ xem: vào draft luôn.
        if (late.length) for (const s of late) this.autoChoosePacks(s.id);
        else this.beginDraft();
        changed = true;
        continue;
      }
      if (this.mode === "auction") {
        if (this.openDeadline === null || this.openDeadline > t) break;
        this.resolveLot();
        changed = true;
        continue;
      }
      let who: string | null = null;
      if (this.mode === "open" || this.mode === "tower") {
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

  /** Chọn ngẫu nhiên số lá còn thiếu, hoặc đặt giá 0 (khi hết giờ hoặc người chơi đã rời phòng). */
  autoPick(id: string): void {
    if (this.stage === "packs") {
      if (this.canChoosePacks(id)) this.autoChoosePacks(id);
      else if (this.chosen.has(id) && !this.opened.has(id)) this.packsOpened(id);
      return;
    }
    if (this.canBid(id)) {
      this.bid(id, 0);
      return;
    }
    if (!this.canPick(id)) return;
    const pack = this.currentPack(id)!;
    const chosen = new Set(shuffle(pack, this.rng).slice(0, this.pickCount(id)));
    this.take(id, chosen);
  }

  /** Người này còn việc phải làm ngay (chọn lá hoặc đặt giá). */
  needsAction(id: string): boolean {
    if (this.stage === "packs") return !this.done && (!this.chosen.has(id) || !this.opened.has(id));
    return this.canPick(id) || this.canBid(id);
  }

  viewFor(id: string): DraftView {
    const mode = this.mode;
    const turnBased = mode === "open" || mode === "tower";
    const players: DraftPlayerView[] = this.seats.map((s, i) => ({
      id: s.id,
      nickname: s.nickname,
      seat: i,
      poolSize: this.pools.get(s.id)!.length,
      waiting: mode === "pass" ? this.queues.get(s.id)!.length : 0,
      picking: turnBased ? !this.done && this.stage === "draft" && this.picker === i : false,
      ...(this.stage === "packs"
        ? { packs: !this.chosen.has(s.id) ? ("choosing" as const) : this.opened.has(s.id) ? ("ready" as const) : ("opening" as const) }
        : {}),
      ...(mode === "auction"
        ? { points: this.pointsOf(s.id), bid: this.bids.has(s.id), full: this.lotsNeeded(s.id) === 0 }
        : {}),
    }));
    const pack = this.currentPack(id);
    return {
      mode,
      step: this.step,
      totalSteps: this.totalSteps,
      pack: pack ? [...pack] : null,
      canPick: this.canPick(id),
      pickCount: this.pickCount(id),
      deadline: this.stage === "packs" ? this.packDeadline : mode === "pass" ? (this.deadlines.get(id) ?? null) : this.openDeadline,
      pool: [...(this.pools.get(id) ?? [])],
      players,
      ...(mode === "tower" && this.stage === "draft" ? { towerLeft: this.stock.length } : {}),
      ...(this.stage === "packs" && this.offers.has(id)
        ? {
            packs: {
              take: this.packCount,
              offers: this.offers.get(id)!.map(({ id: pid, game, tier }) => ({ id: pid, game, tier })),
              chosen: this.chosen.get(id) ?? null,
              opened: this.chosen.has(id) ? this.chosenPacks(id).map((p) => ({ ...p, cards: [...p.cards] })) : null,
              done: this.opened.has(id),
            },
          }
        : {}),
      ...(mode === "auction"
        ? { auction: { points: this.pointsOf(id), myBid: this.bids.get(id) ?? null, last: this.lastResult } }
        : {}),
    };
  }
}
