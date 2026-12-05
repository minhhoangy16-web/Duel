// Bộ luật trận đấu, chạy hoàn toàn trên máy chủ.
//
// Cả ván là một "generator": mỗi khi cần một người chơi quyết định, nó dừng lại
// và trả về một câu hỏi (Ask). Câu trả lời được đưa vào bằng answer(), ván chạy
// tiếp tới câu hỏi kế tiếp. Nhờ vậy luật được viết thẳng từ trên xuống, dễ đọc.
import {
  CARD_BY_ID,
  CHOOSE_MS,
  HAND_LIMIT,
  MONSTER_ZONES,
  RESPOND_MS,
  STARTING_HAND,
  STARTING_LP,
  ST_ZONES,
  type Ability,
  type Action,
  type Attribute,
  type Card,
  type CardQuery,
  type CardView,
  type Cost,
  type DuelPlayerView,
  type DuelView,
  type Effect,
  type FusionCard,
  type FusionMaterial,
  type LogEntry,
  type MonsterCard,
  type MonsterFilter,
  type Phase,
  type PlayerRef,
  type PromptOption,
  type Reason,
  type ReasonKey,
  type Side,
  type SummonFrom,
  type Target,
  type Trigger,
} from "@duel/shared";
import { mulberry32 } from "./rng.ts";

// ---------------------------------------------------------------------------
// Kiểu dữ liệu bên trong
// ---------------------------------------------------------------------------

type Zone = "deck" | "hand" | "extra" | "monster" | "st" | "gy" | "banished" | "gone";
type TriggerEffect = Extract<Effect, { kind: "trigger" }>;
type MonsterLike = MonsterCard | FusionCard;

export interface Inst {
  uid: string;
  card: Card;
  token: boolean;
  owner: string;
  controller: string;
  zone: Zone;
  faceUp: boolean;
  position: "atk" | "def";
  /** Lượt (số thứ tự toàn ván) lá này lên sân / được set. */
  enteredTurn: number;
  summonedThisTurn: boolean;
  positionChangedTurn: number;
  attacks: number;
  mods: { atk: number; def: number; until: "turn" | "field" | "battle" }[];
  grants: Ability[];
  equippedTo: string | null;
  /** Hiệu ứng "mỗi lượt 1 lần": số hiệu ứng → lượt đã dùng. */
  used: Map<number, number>;
  indestructibleUsedTurn: number;
  /** Đang bị người khác lấy quyền điều khiển: id người điều khiển trước đó (trả lại cuối lượt). */
  borrowedFrom: string | null;
  /** Thuộc tính các quái đã hiến tế để Triệu hồi Thường lá này. */
  tributedAttrs: Attribute[];
}

export interface Player {
  id: string;
  nickname: string;
  seat: number;
  lp: number;
  deck: Inst[];
  hand: Inst[];
  extra: Inst[];
  monsters: (Inst | null)[];
  st: (Inst | null)[];
  gy: Inst[];
  banished: Inst[];
  eliminated: boolean;
  turnsTaken: number;
  normalSummonedTurn: number;
  /** Lượt mà người này không nhận sát thương chiến đấu (Khiên Bảo Toàn). */
  shieldTurn: number;
  connected: boolean;
}

export type GameEvent =
  | { t: "summon"; kind: "normal" | "special" | "fusion" | "flip"; inst: Inst; player: string }
  | { t: "flip"; inst: Inst }
  | { t: "attack"; attacker: Inst; player: string; target: Inst | null }
  | { t: "destroyed"; inst: Inst; controller: string; byBattle: boolean; other: Inst | null }
  | { t: "battleDamage"; inst: Inst; damaged: string }
  | { t: "standby"; player: string }
  | { t: "discarded"; inst: Inst; player: string }
  | { t: "end" };

interface Ctx {
  source: Inst;
  controller: string;
  effect: TriggerEffect;
  effectIndex: number;
  opp: string | null;
  event: GameEvent | null;
  /** Mục tiêu đã chọn ở hành động trước ("same"). */
  last: Inst[];
  lastDestroyed: { inst: Inst; atk: number; controller: string; faceUpMonster: boolean }[];
  /** Equip: quái sẽ được trang bị. */
  equipTarget: Inst | null;
  /** Kết quả xúc xắc / đồng xu vừa tung (đồng xu: 1 = ngửa, 2 = sấp). */
  roll?: number;
  /** Người điều khiển các lá ở hành động trước (trước khi chúng rời sân). */
  lastCtrl?: string[];
  /** Trap Phản đòn: mắt xích sẽ bị vô hiệu. */
  negates?: Link | null;
}

interface Link {
  ctx: Ctx;
  /**
   * "card": Spell/Trap được kích hoạt (đi vào mộ sau khi chạy). "effect": hiệu ứng quái.
   * "continuous": Spell/Trap Duy trì vừa lật ngửa. "continuousRun": Duy trì lật ngửa và dùng hiệu ứng ngay.
   */
  kind: "card" | "effect" | "continuous" | "continuousRun";
  negated?: boolean;
}

export interface Ask {
  player: string;
  reason: Reason;
  options: PromptOption[];
  min: number;
  max: number;
  timer: "turn" | "respond" | "choose";
}

type Gen<T = void> = Generator<Ask, T, string[]>;

export interface DuelSeat {
  id: string;
  nickname: string;
  deck: string[];
  extra: string[];
}

export interface DuelOptions {
  seed?: number;
  now?: () => number;
  /** Chỉ dùng khi kiểm thử: không xáo deck, không xếp ghế ngẫu nhiên, người đầu tiên đi trước. */
  fixed?: boolean;
}

class GameOver extends Error {}

const isMonsterCard = (c: Card): c is MonsterLike => c.type === "monster" || c.type === "fusion";
const isFusionSpell = (c: Card) => c.type === "spell" && c.effects.some((e) => e.kind === "trigger" && e.actions.some((a) => a.do === "fusion"));
const passiveN = (c: Card, rule: Extract<Effect, { kind: "passive" }>["rule"]) => {
  const e = c.effects.find((x) => x.kind === "passive" && x.rule === rule);
  return e && e.kind === "passive" ? e.n : 0;
};
const MAX_LOG = 80;

// ---------------------------------------------------------------------------
// Ván đấu
// ---------------------------------------------------------------------------

export class Duel {
  readonly players: Player[];
  turn = 0;
  turnPlayer: Player;
  phase: Phase = "draw";
  turnDeadline: number | null = null;
  over = false;
  winner: string | null = null;
  isDraw = false;
  chain: Link[] = [];
  battle: { attacker: Inst; player: string; target: Inst | null; negated: boolean } | null = null;
  log: LogEntry[] = [];
  private logN = 0;
  private uidN = 0;
  private pending: GameEvent[] = [];
  private readonly rng: () => number;
  private readonly gen: Gen;
  /** Câu hỏi đang chờ trả lời. */
  current: { ask: Ask; deadline: number | null } | null = null;

  private readonly now: () => number;

  constructor(seats: DuelSeat[], opts: DuelOptions = {}) {
    this.rng = mulberry32(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.now = opts.now ?? Date.now;
    // Xếp chỗ ngồi ngẫu nhiên quanh bàn 4 ghế.
    const order = opts.fixed ? [...seats] : this.shuffle(seats);
    this.players = order.map((s, i) => {
      const p: Player = {
        id: s.id,
        nickname: s.nickname,
        seat: i,
        lp: STARTING_LP,
        deck: [],
        hand: [],
        extra: [],
        monsters: Array(MONSTER_ZONES).fill(null),
        st: Array(ST_ZONES).fill(null),
        gy: [],
        banished: [],
        eliminated: false,
        turnsTaken: 0,
        normalSummonedTurn: -1,
        shieldTurn: -1,
        connected: true,
      };
      p.deck = (opts.fixed ? [...s.deck] : this.shuffle(s.deck)).map((id) => this.make(id, p.id, "deck"));
      p.extra = s.extra.map((id) => this.make(id, p.id, "extra"));
      return p;
    });
    this.turnPlayer = opts.fixed ? this.players[0] : this.players[Math.floor(this.rng() * this.players.length)];
    this.gen = this.game();
    this.advance(undefined);
  }

  // ---------- Điều khiển từ bên ngoài ----------

  /** Trả lời câu hỏi đang chờ. Trả về mã lỗi hoặc null. */
  answer(playerId: string, raw: unknown): "not_your_turn" | "bad_answer" | "wrong_phase" | null {
    if (this.over || !this.current) return "wrong_phase";
    const { ask } = this.current;
    if (ask.player !== playerId) return "not_your_turn";
    if (!Array.isArray(raw)) return "bad_answer";
    const ids = [...new Set(raw)];
    if (ids.length !== raw.length || ids.length < ask.min || ids.length > ask.max) return "bad_answer";
    if (!ids.every((id) => typeof id === "string" && ask.options.some((o) => o.id === id))) return "bad_answer";
    this.advance(ids as string[]);
    return null;
  }

  /** Mốc hết giờ của câu hỏi đang chờ. */
  nextDeadline(): number | null {
    return this.over ? null : (this.current?.deadline ?? null);
  }

  /** Hết giờ: máy trả lời giúp. Trả về true nếu có thay đổi. */
  tick(): boolean {
    let changed = false;
    for (let guard = 0; guard < 50 && !this.over && this.current; guard++) {
      const d = this.current.deadline;
      if (d === null || d > this.now()) break;
      this.advance(this.autoAnswer(this.current.ask));
      changed = true;
    }
    return changed;
  }

  /** Người chơi rời trận hoặc rớt mạng quá lâu: xử thua. */
  concede(playerId: string): void {
    const p = this.player(playerId);
    if (!p || p.eliminated || this.over) return;
    this.log_("concede", { player: p.id });
    this.eliminate(p);
    try {
      this.checkWinner();
    } catch (e) {
      if (e instanceof GameOver) return;
      throw e;
    }
    if (this.current?.ask.player === playerId) this.advance(this.autoAnswer(this.current.ask));
  }

  setConnected(playerId: string, connected: boolean): void {
    const p = this.player(playerId);
    if (p) p.connected = connected;
  }

  private advance(answer: string[] | undefined): void {
    try {
      const r = this.gen.next(answer as string[]);
      if (r.done) {
        this.current = null;
        return;
      }
      const ask = r.value;
      const deadline =
        ask.timer === "turn" ? null : this.now() + (ask.timer === "respond" ? RESPOND_MS : CHOOSE_MS);
      this.current = { ask, deadline };
    } catch (e) {
      if (!(e instanceof GameOver)) throw e;
      this.current = null;
    }
  }

  /** Câu trả lời mặc định khi hết giờ. */
  autoAnswer(ask: Ask): string[] {
    const by = (act: string) => ask.options.find((o) => o.act === act);
    const pass = by("pass") ?? by("endTurn") ?? by("no");
    if (pass && ask.min <= 1) return [pass.id];
    const picks = this.shuffle(ask.options).slice(0, Math.max(ask.min, 1));
    return picks.slice(0, ask.max).map((o) => o.id);
  }

  // ---------- Tiện ích ----------

  private shuffle<T>(items: readonly T[]): T[] {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  private make(cardId: string, owner: string, zone: Zone): Inst {
    const card = CARD_BY_ID.get(cardId);
    if (!card) throw new Error(`unknown_card:${cardId}`);
    return this.makeInst(card, owner, zone, false);
  }

  private makeInst(card: Card, owner: string, zone: Zone, token: boolean): Inst {
    return {
      uid: `c${++this.uidN}`,
      card,
      token,
      owner,
      controller: owner,
      zone,
      faceUp: false,
      position: "atk",
      enteredTurn: 0,
      summonedThisTurn: false,
      positionChangedTurn: -1,
      attacks: 0,
      mods: [],
      grants: [],
      equippedTo: null,
      used: new Map(),
      indestructibleUsedTurn: -1,
      borrowedFrom: null,
      tributedAttrs: [],
    };
  }

  player(id: string): Player | undefined {
    return this.players.find((p) => p.id === id);
  }

  private P(id: string): Player {
    return this.player(id)!;
  }

  alive(): Player[] {
    return this.players.filter((p) => !p.eliminated);
  }

  /** Người còn trong trận, bắt đầu từ người ngồi sau `afterId`, theo chiều kim đồng hồ. */
  private orderAfter(afterId: string): Player[] {
    const start = this.P(afterId).seat;
    return [...this.players]
      .sort((a, b) => ((a.seat - start - 1 + 8) % 4) - ((b.seat - start - 1 + 8) % 4))
      .filter((p) => !p.eliminated);
  }

  opponents(id: string): Player[] {
    return this.alive().filter((p) => p.id !== id);
  }

  /** Người đối diện: ghế bên kia bàn; ghế đó trống thì người kế tiếp theo chiều kim đồng hồ. */
  opposite(id: string): Player | null {
    const me = this.P(id);
    const others = this.opponents(id);
    if (others.length === 0) return null;
    if (others.length === 1) return others[0];
    for (let k = 2; k < 6; k++) {
      const seat = (me.seat + k) % 4;
      const p = others.find((o) => o.seat === seat);
      if (p) return p;
    }
    return others[0];
  }

  private log_(key: string, extra: Omit<LogEntry, "n" | "key"> = {}): void {
    this.log.push({ n: ++this.logN, key, ...extra });
    if (this.log.length > MAX_LOG) this.log.splice(0, this.log.length - MAX_LOG);
  }

  private name(i: Inst): string | undefined {
    return i.token ? undefined : i.card.id;
  }

  // ---------- Chỉ số quái ----------

  /** Mọi lá ngửa trên sân. */
  private faceUpField(): Inst[] {
    const out: Inst[] = [];
    for (const p of this.alive()) {
      for (const m of p.monsters) if (m && m.faceUp) out.push(m);
      for (const s of p.st) if (s && s.faceUp) out.push(s);
    }
    return out;
  }

  /** Các hiệu ứng luôn có tác dụng đang áp lên quái này. */
  private statics(m: Inst): Extract<Effect, { kind: "static" }>[] {
    if (m.zone !== "monster" || !m.faceUp) return [];
    const out: Extract<Effect, { kind: "static" }>[] = [];
    for (const src of this.faceUpField()) {
      // Spell/Trap Continuous chưa kích hoạt xong (đang trong chain) vẫn tính là ngửa: chấp nhận.
      for (const e of src.card.effects) {
        if (e.kind !== "static") continue;
        if (this.staticHits(e.target, src, m)) out.push(e);
      }
    }
    return out;
  }

  private staticHits(t: Target, src: Inst, m: Inst): boolean {
    switch (t.kind) {
      case "this":
        return src === m;
      case "equipped":
        return src.zone === "st" && src.equippedTo === m.uid;
      case "monster": {
        if (src.zone === "monster" && !src.faceUp) return false;
        const players = this.sidePlayers(t.side, src.controller, null);
        if (!players.some((p) => p.id === m.controller)) return false;
        // Không dùng ATK đã cộng hiệu ứng ở đây để tránh vòng lặp.
        return this.matches(m, t.filter, src, true);
      }
      default:
        return false;
    }
  }

  atk(m: Inst): number {
    if (!isMonsterCard(m.card)) return 0;
    let v = m.card.atk;
    for (const e of this.statics(m)) v += e.atk ?? 0;
    for (const x of m.mods) v += x.atk;
    return Math.max(0, v);
  }

  def(m: Inst): number {
    if (!isMonsterCard(m.card)) return 0;
    let v = m.card.def;
    for (const e of this.statics(m)) v += e.def ?? 0;
    for (const x of m.mods) v += x.def;
    return Math.max(0, v);
  }

  abilities(m: Inst): Ability[] {
    const out = new Set<Ability>(m.grants);
    for (const e of this.statics(m)) if (e.ability) out.add(e.ability);
    return [...out];
  }

  private has(m: Inst, a: Ability): boolean {
    return m.zone === "monster" && m.faceUp && this.abilities(m).includes(a);
  }

  private level(m: Inst): number {
    return isMonsterCard(m.card) ? m.card.level : 0;
  }

  /** Quái có khớp điều kiện không. Điều kiện về chỉ số chỉ xét quái ngửa. */
  private matches(m: Inst, f: MonsterFilter | undefined, src: Inst | null, baseAtk = false): boolean {
    if (!isMonsterCard(m.card)) return false;
    if (!f) return true;
    if (f.other && src === m) return false;
    if (f.position && m.zone === "monster" && m.position !== f.position) return false;
    if (f.faceUp && !(m.zone === "monster" && m.faceUp)) return false;
    if (f.fusion && m.card.type !== "fusion") return false;
    const needsFace = f.game || f.attribute || f.name || f.maxLevel != null || f.minLevel != null || f.maxAtk != null || f.minAtk != null;
    if (needsFace && m.zone === "monster" && !m.faceUp) return false;
    const c = m.card;
    if (f.game && (m.token || c.game !== f.game)) return false;
    if (f.attribute && c.attribute !== f.attribute) return false;
    if (f.name && c.name.en !== f.name) return false;
    if (f.maxLevel != null && c.level > f.maxLevel) return false;
    if (f.minLevel != null && c.level < f.minLevel) return false;
    const atk = m.zone === "monster" && !baseAtk ? this.atk(m) : c.atk;
    if (f.maxAtk != null && atk > f.maxAtk) return false;
    if (f.minAtk != null && atk < f.minAtk) return false;
    return true;
  }

  private queryMatches(i: Inst, q: CardQuery, me?: Player): boolean {
    if (q.type === "monster") return i.card.type === "monster" && this.matches(i, q.filter, null);
    if (q.type === "fusionSpell") return isFusionSpell(i.card);
    if (q.type === "fusionBase") {
      const name = i.card.name.en;
      return i.card.type === "monster" && !!me?.extra.some((f) => f.card.type === "fusion" && f.card.base === name);
    }
    return i.card.type === q.type;
  }

  // ---------- Di chuyển bài ----------

  private freeMonsterZones(p: Player): number {
    return p.monsters.filter((z) => z === null).length;
  }

  private freeStZones(p: Player): number {
    return p.st.filter((z) => z === null).length;
  }

  private removeFromZone(i: Inst): void {
    const p = this.P(i.controller);
    const o = this.P(i.owner);
    const drop = (arr: (Inst | null)[], keepSlots: boolean) => {
      const k = arr.indexOf(i);
      if (k < 0) return;
      if (keepSlots) arr[k] = null;
      else arr.splice(k, 1);
    };
    drop(p.monsters, true);
    drop(p.st, true);
    for (const pl of [p, o]) {
      drop(pl.hand, false);
      drop(pl.deck, false);
      drop(pl.extra, false);
      drop(pl.gy, false);
      drop(pl.banished, false);
    }
  }

  /** Dọn trạng thái khi rời sân, kéo theo Equip đang gắn. */
  private leaveField(i: Inst): void {
    const wasMonster = i.zone === "monster";
    i.mods = [];
    i.grants = [];
    i.equippedTo = null;
    i.summonedThisTurn = false;
    i.attacks = 0;
    i.borrowedFrom = null;
    i.tributedAttrs = [];
    if (wasMonster) {
      for (const p of this.players)
        for (const s of p.st) if (s && s.equippedTo === i.uid) this.moveTo(s, "gy");
    }
  }

  /** Đưa lá tới vùng mới (không qua sân). Token rời sân thì biến mất; Fusion về tay thì về Extra Deck. */
  private moveTo(i: Inst, zone: "hand" | "gy" | "banished" | "deck" | "extra"): void {
    const fromField = i.zone === "monster" || i.zone === "st";
    if (fromField) this.leaveField(i);
    this.removeFromZone(i);
    i.controller = i.owner;
    i.faceUp = zone !== "hand" && zone !== "deck" && zone !== "extra";
    i.position = "atk";
    if (i.token && zone !== "deck") {
      i.zone = "gone";
      return;
    }
    let target = zone;
    if (zone === "hand" && i.card.type === "fusion") target = "extra";
    const o = this.P(i.owner);
    i.zone = target;
    if (target === "hand") o.hand.push(i);
    else if (target === "gy") {
      o.gy.push(i);
      this.burnOnGy(i);
    } else if (target === "banished") o.banished.push(i);
    else if (target === "deck") o.deck.push(i);
    else o.extra.push(i);
  }

  /** Rukkhadevata: mỗi lá của đối thủ vào mộ gây sát thương cho chủ lá đó. */
  private burnOnGy(i: Inst): void {
    const owner = this.P(i.owner);
    if (owner.eliminated) return;
    for (const p of this.opponents(owner.id)) {
      for (const m of p.monsters) {
        const n = m && m.faceUp ? passiveN(m.card, "burnOppToGy") : 0;
        if (n > 0) {
          this.log_("burn", { player: owner.id, cardId: this.name(m!), value: n });
          this.changeLp(owner, -n);
        }
      }
    }
  }

  /** Bỏ 1 lá từ tay vào mộ (do hiệu ứng hoặc chi phí). */
  private discardCard(c: Inst): void {
    const owner = c.owner;
    this.moveTo(c, "gy");
    this.log_("discard", { player: owner, cardId: this.name(c) });
    this.pending.push({ t: "discarded", inst: c, player: owner });
  }

  private placeMonster(i: Inst, controller: Player, faceUp: boolean, position: "atk" | "def"): boolean {
    const k = controller.monsters.indexOf(null);
    if (k < 0) return false;
    this.removeFromZone(i);
    controller.monsters[k] = i;
    i.controller = controller.id;
    i.zone = "monster";
    i.faceUp = faceUp;
    i.position = position;
    i.enteredTurn = this.turn;
    i.summonedThisTurn = true;
    i.attacks = 0;
    return true;
  }

  private placeST(i: Inst, controller: Player, faceUp: boolean): boolean {
    const k = controller.st.indexOf(null);
    if (k < 0) return false;
    this.removeFromZone(i);
    controller.st[k] = i;
    i.controller = controller.id;
    i.zone = "st";
    i.faceUp = faceUp;
    i.enteredTurn = this.turn;
    return true;
  }

  private drawCards(p: Player, n: number): void {
    for (let k = 0; k < n; k++) {
      const top = p.deck[0];
      if (!top) {
        this.log_("deckOut", { player: p.id });
        this.eliminate(p);
        this.checkWinner();
        return;
      }
      this.moveTo(top, "hand");
    }
    if (n > 0) this.log_("draw", { player: p.id, value: n });
  }

  // ---------- LP, bị loại, thắng ----------

  private changeLp(p: Player, delta: number): void {
    if (p.eliminated || delta === 0) return;
    p.lp = Math.max(0, p.lp + delta);
    this.log_(delta < 0 ? "damage" : "heal", { player: p.id, value: Math.abs(delta) });
  }

  /** Loại mọi người đã về 0 LP cùng lúc. */
  private checkDeaths(): void {
    const dead = this.alive().filter((p) => p.lp <= 0);
    if (dead.length === 0) return;
    const survivorsBefore = this.alive().length;
    for (const p of dead) {
      this.log_("eliminated", { player: p.id });
      this.eliminate(p);
    }
    if (this.alive().length === 0 && survivorsBefore > 0) {
      this.isDraw = true;
      this.over = true;
      this.log_("drawGame");
      throw new GameOver();
    }
    this.checkWinner();
  }

  private eliminate(p: Player): void {
    if (p.eliminated) return;
    p.eliminated = true;
    for (const z of [...p.monsters, ...p.st]) if (z) this.leaveField(z);
    p.monsters = p.monsters.map(() => null);
    p.st = p.st.map(() => null);
    for (const q of this.players)
      for (const s of q.st) if (s && s.equippedTo && !this.findInst(s.equippedTo)) this.moveTo(s, "gy");
  }

  /** Còn 1 người thì kết thúc. */
  private checkWinner(): boolean {
    const left = this.alive();
    if (left.length > 1) return false;
    this.over = true;
    this.current = null;
    if (left.length === 1) {
      this.winner = left[0].id;
      this.log_("win", { player: left[0].id });
    } else {
      this.isDraw = true;
      this.log_("drawGame");
    }
    throw new GameOver();
  }

  private findInst(uid: string): Inst | null {
    for (const p of this.players) {
      for (const m of p.monsters) if (m?.uid === uid) return m;
      for (const s of p.st) if (s?.uid === uid) return s;
    }
    return null;
  }

  // ---------- Hỏi người chơi ----------

  private *ask(player: string, key: ReasonKey, options: PromptOption[], min = 1, max = 1, timer: Ask["timer"] = "choose", extra: Partial<Reason> = {}): Gen<string[]> {
    const p = this.P(player);
    const a: Ask = { player, reason: { key, ...extra }, options, min: Math.min(min, options.length), max: Math.min(max, options.length), timer };
    if (p.eliminated || options.length === 0) return a.min === 0 ? [] : this.autoAnswer(a);
    return yield a;
  }

  /** Chọn đúng n lá trong danh sách. */
  private *chooseCards(player: string, key: ReasonKey, cards: Inst[], n: number, cardId?: string, reveal = true): Gen<Inst[]> {
    if (n <= 0 || cards.length === 0) return [];
    const count = Math.min(n, cards.length);
    if (cards.length === count && key !== "search" && key !== "recover" && key !== "summonCard") return [...cards];
    const options: PromptOption[] = cards.map((c) => ({
      id: c.uid,
      act: "card",
      uid: c.uid,
      ...(reveal || c.faceUp || c.controller === player ? { cardId: this.name(c) ?? `token:${c.card.name.en}` } : {}),
    }));
    const ids = yield* this.ask(player, key, options, count, count, "choose", { ...(cardId ? { cardId } : {}), n: count });
    return ids.map((id) => cards.find((c) => c.uid === id)!).filter(Boolean);
  }

  private *choosePlayer(player: string, candidates: Player[], cardId?: string): Gen<Player | null> {
    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];
    const ids = yield* this.ask(
      player,
      "chooseOpp",
      candidates.map((p) => ({ id: p.id, act: "player", player: p.id })),
      1,
      1,
      "choose",
      cardId ? { cardId } : {},
    );
    return this.P(ids[0]);
  }

  private *yesNo(player: string, key: ReasonKey, cardId?: string): Gen<boolean> {
    const ids = yield* this.ask(
      player,
      key,
      [
        { id: "yes", act: "yes" },
        { id: "no", act: "no" },
      ],
      1,
      1,
      "choose",
      cardId ? { cardId } : {},
    );
    return ids[0] === "yes";
  }

  private *choosePosition(player: string, cardId?: string): Gen<"atk" | "def"> {
    const ids = yield* this.ask(
      player,
      "position",
      [
        { id: "atk", act: "atk" },
        { id: "def", act: "def" },
      ],
      1,
      1,
      "choose",
      cardId ? { cardId } : {},
    );
    return ids[0] === "def" ? "def" : "atk";
  }

  // ---------- Vòng lặp chính ----------

  private *game(): Gen {
    if (this.alive().length < 2) this.checkWinner();
    for (const p of this.players) this.drawCards(p, STARTING_HAND);
    this.log_("start", { player: this.turnPlayer.id });
    for (let guard = 0; guard < 10000; guard++) {
      yield* this.playTurn(this.turnPlayer);
      const next = this.orderAfter(this.turnPlayer.id)[0];
      if (!next) return;
      this.turnPlayer = next;
    }
  }

  private *playTurn(p: Player): Gen {
    this.turn++;
    // Không giới hạn thời gian lượt (Minh yêu cầu bỏ đồng hồ đếm lượt).
    this.turnDeadline = null;
    for (const q of this.players) {
      for (const m of q.monsters) if (m) {
        m.attacks = 0;
        m.summonedThisTurn = false;
      }
    }
    this.log_("turn", { player: p.id, value: this.turn });

    this.phase = "draw";
    if (p.turnsTaken > 0) this.drawCards(p, 1);
    p.turnsTaken++;
    if (p.eliminated) return;

    this.phase = "standby";
    this.pending.push({ t: "standby", player: p.id });
    yield* this.flush(p.id, false);
    if (p.eliminated) return;

    this.phase = "main1";
    const next = yield* this.mainPhase(p);
    if (next === "battle" && !p.eliminated) {
      this.phase = "battle";
      const after = yield* this.battlePhase(p);
      if (after === "main2" && !p.eliminated) {
        this.endBattleMods();
        this.phase = "main2";
        yield* this.mainPhase(p);
      }
    }
    if (p.eliminated) return;
    this.endBattleMods();

    this.phase = "end";
    this.pending.push({ t: "end" });
    yield* this.flush(p.id, true);
    if (!p.eliminated && p.hand.length > HAND_LIMIT) {
      const extra = p.hand.length - HAND_LIMIT;
      const out = yield* this.chooseCards(p.id, "endDiscard", p.hand, extra);
      for (const c of out) {
        this.moveTo(c, "gy");
        this.log_("discard", { player: p.id, cardId: this.name(c) });
      }
    }
    // Trả lại quái bị lấy quyền điều khiển.
    for (const q of this.players) {
      for (const m of q.monsters) {
        if (!m || !m.borrowedFrom) continue;
        const back = this.P(m.borrowedFrom);
        m.borrowedFrom = null;
        if (!back.eliminated && this.freeMonsterZones(back) > 0) {
          const faceUp = m.faceUp;
          const pos = m.position;
          this.placeMonster(m, back, faceUp, pos);
          this.log_("controlBack", { player: back.id, cardId: faceUp ? this.name(m) : undefined });
        } else this.moveTo(m, "gy");
      }
    }
    // Hết hiệu ứng "đến hết lượt".
    for (const q of this.players) {
      for (const m of q.monsters) if (m) {
        m.mods = m.mods.filter((x) => x.until === "field");
        m.grants = [];
      }
    }
  }

  /** Hết hiệu ứng "đến hết Battle Phase". */
  private endBattleMods(): void {
    for (const q of this.players) for (const m of q.monsters) if (m) m.mods = m.mods.filter((x) => x.until !== "battle");
  }

  // ---------- Main Phase ----------

  private tributesNeeded(m: Inst): number {
    const lv = this.level(m);
    return lv >= 7 ? 2 : lv >= 5 ? 1 : 0;
  }

  private canNormalSummon(p: Player, m: Inst): boolean {
    if (m.card.type !== "monster" || p.normalSummonedTurn === this.turn) return false;
    const t = this.tributesNeeded(m);
    const mine = p.monsters.filter(Boolean).length;
    return t === 0 ? this.freeMonsterZones(p) > 0 : mine >= t;
  }

  mainOptions(p: Player): PromptOption[] {
    const opts: PromptOption[] = [];
    for (const c of p.hand) {
      c.card.effects.forEach((e, k) => {
        if (e.kind === "trigger" && e.trigger.when === "handSummon" && this.canHandSummon(p, c, e))
          opts.push({ id: `hss:${c.uid}:${k}`, act: "specialSummon", uid: c.uid, effect: k });
      });
      if (this.canNormalSummon(p, c)) {
        opts.push({ id: `summon:${c.uid}`, act: "summon", uid: c.uid });
        opts.push({ id: `set:${c.uid}`, act: "set", uid: c.uid });
      }
      if ((c.card.type === "spell" || c.card.type === "trap") && this.freeStZones(p) > 0) {
        opts.push({ id: `setST:${c.uid}`, act: "setST", uid: c.uid });
        if (c.card.type === "spell" && this.canActivateCard(p, c, [], true)) opts.push({ id: `act:${c.uid}:0`, act: "activate", uid: c.uid, effect: 0 });
      }
    }
    for (const m of p.monsters) {
      if (!m) continue;
      if (!m.faceUp && m.enteredTurn < this.turn && m.positionChangedTurn !== this.turn)
        opts.push({ id: `flip:${m.uid}`, act: "flipSummon", uid: m.uid });
      if (m.faceUp && !m.summonedThisTurn && m.attacks === 0 && m.positionChangedTurn !== this.turn)
        opts.push({ id: `pos:${m.uid}`, act: "position", uid: m.uid });
      if (m.faceUp) {
        m.card.effects.forEach((e, k) => {
          if (e.kind === "trigger" && e.trigger.when === "ignition" && this.canIgnite(p, m, e, k))
            opts.push({ id: `act:${m.uid}:${k}`, act: "activate", uid: m.uid, effect: k });
        });
      }
    }
    for (const s of p.st) {
      if (s && !s.faceUp && this.canActivateCard(p, s, [], true)) opts.push({ id: `act:${s.uid}:0`, act: "activate", uid: s.uid, effect: 0 });
    }
    if (this.phase === "main1" && p.turnsTaken > 1) opts.push({ id: "toBattle", act: "toBattle" });
    opts.push({ id: "endTurn", act: "endTurn" });
    return opts;
  }

  private *mainPhase(p: Player): Gen<"battle" | "end"> {
    for (let guard = 0; guard < 500 && !p.eliminated; guard++) {
      const options = this.mainOptions(p);
      const [id] = yield* this.ask(p.id, "main", options, 1, 1, "turn");
      if (id === "toBattle") return "battle";
      if (id === "endTurn") return "end";
      const [kind, uid, eff] = id.split(":");
      const c = this.ownInst(p, uid);
      if (!c) continue;
      if (kind === "summon" || kind === "set") yield* this.normalSummon(p, c, kind === "set");
      else if (kind === "flip") yield* this.flipSummon(p, c);
      else if (kind === "pos") this.changePosition(p, c);
      else if (kind === "setST") this.setST(p, c);
      else if (kind === "act") yield* this.activate(p, c, Number(eff), []);
      else if (kind === "hss") yield* this.handSummon(p, c, Number(eff));
      this.checkDeaths();
    }
    return "end";
  }

  /** Quái tự Triệu hồi Đặc biệt từ tay (Huohuo, Pyrois, Tsukishiro Yanagi). */
  private canHandSummon(p: Player, c: Inst, e: TriggerEffect): boolean {
    const t = e.trigger;
    if (t.when !== "handSummon" || c.zone !== "hand" || this.freeMonsterZones(p) === 0) return false;
    if (t.lowerLp && !this.opponents(p.id).some((o) => o.lp > p.lp)) return false;
    if (t.control && !p.monsters.some((m) => m && m.faceUp && this.matches(m, t.control, null))) return false;
    return this.canPay(p, c, e.cost);
  }

  private *handSummon(p: Player, c: Inst, k: number): Gen {
    const e = c.card.effects[k];
    if (!e || e.kind !== "trigger" || !this.canHandSummon(p, c, e)) return;
    yield* this.payCost(p, c, e.cost);
    if (c.zone !== "hand" || this.freeMonsterZones(p) === 0) return;
    const pos = yield* this.choosePosition(p.id, this.name(c));
    this.placeMonster(c, p, true, pos);
    this.log_("specialSummon", { player: p.id, cardId: this.name(c), uid: c.uid });
    this.pending.push({ t: "summon", kind: "special", inst: c, player: p.id });
    yield* this.flush(p.id, true);
  }

  private ownInst(p: Player, uid: string): Inst | null {
    return [...p.hand, ...p.monsters, ...p.st].find((c) => c?.uid === uid) ?? null;
  }

  private *normalSummon(p: Player, m: Inst, set: boolean): Gen {
    const t = this.tributesNeeded(m);
    if (t > 0) {
      const mine = p.monsters.filter((x): x is Inst => !!x);
      const victims = yield* this.chooseCards(p.id, "tribute", mine, t, this.name(m));
      m.tributedAttrs = victims.filter((v) => isMonsterCard(v.card) && !v.token).map((v) => (v.card as MonsterLike).attribute);
      for (const v of victims) {
        this.moveTo(v, "gy");
        this.log_("tribute", { player: p.id, cardId: v.faceUp ? this.name(v) : undefined, uid: v.uid });
      }
    }
    p.normalSummonedTurn = this.turn;
    const attrs = m.tributedAttrs;
    if (set) {
      this.placeMonster(m, p, false, "def");
      this.log_("setMonster", { player: p.id, uid: m.uid });
      return;
    }
    this.placeMonster(m, p, true, "atk");
    m.tributedAttrs = attrs;
    this.log_("summon", { player: p.id, cardId: this.name(m), uid: m.uid });
    this.pending.push({ t: "summon", kind: "normal", inst: m, player: p.id });
    yield* this.flush(p.id, true);
  }

  private *flipSummon(p: Player, m: Inst): Gen {
    m.faceUp = true;
    m.position = "atk";
    m.positionChangedTurn = this.turn;
    this.log_("flipSummon", { player: p.id, cardId: this.name(m), uid: m.uid });
    this.pending.push({ t: "flip", inst: m }, { t: "summon", kind: "flip", inst: m, player: p.id });
    yield* this.flush(p.id, true);
  }

  private changePosition(p: Player, m: Inst): void {
    m.position = m.position === "atk" ? "def" : "atk";
    m.positionChangedTurn = this.turn;
    this.log_("position", { player: p.id, cardId: this.name(m), target: m.position });
  }

  private setST(p: Player, c: Inst): void {
    if (!this.placeST(c, p, false)) return;
    this.log_("setST", { player: p.id, uid: c.uid });
  }

  // ---------- Kích hoạt ----------

  /** Hiệu ứng đầu tiên có làm được gì không (để không kích hoạt lá vô ích). */
  private canIgnite(p: Player, m: Inst, e: TriggerEffect, k: number): boolean {
    if (this.chain.length > 0 || p.id !== this.turnPlayer.id) return false;
    if (e.oncePerTurn && m.used.get(k) === this.turn) return false;
    if (!this.canPay(p, m, e.cost)) return false;
    return this.firstActionPossible(e, m, p.id, null);
  }

  private canPay(p: Player, src: Inst, cost: Cost | undefined): boolean {
    if (!cost) return true;
    if ("payLp" in cost) return p.lp > cost.payLp;
    if ("discard" in cost) return p.hand.filter((c) => c !== src).length >= cost.discard;
    return p.monsters.filter((m) => m && m !== src).length >= cost.tribute;
  }

  private *payCost(p: Player, src: Inst, cost: Cost | undefined): Gen {
    if (!cost) return;
    if ("payLp" in cost) {
      this.changeLp(p, -cost.payLp);
      return;
    }
    if ("discard" in cost) {
      const out = yield* this.chooseCards(p.id, "discard", p.hand.filter((c) => c !== src), cost.discard, this.name(src));
      for (const c of out) this.discardCard(c);
      return;
    }
    const out = yield* this.chooseCards(p.id, "tribute", p.monsters.filter((m): m is Inst => !!m && m !== src), cost.tribute, this.name(src));
    for (const c of out) this.moveTo(c, "gy");
  }

  /** Lá Spell/Trap (trên tay hoặc úp) có kích hoạt được bây giờ không. */
  canActivateCard(p: Player, c: Inst, events: GameEvent[], mainSpeed: boolean): boolean {
    const card = c.card;
    if (card.type !== "spell" && card.type !== "trap") return false;
    const inHand = c.zone === "hand";
    const myTurn = p.id === this.turnPlayer.id;
    const inMain = this.phase === "main1" || this.phase === "main2";
    if (inHand && this.freeStZones(p) === 0) return false;
    if (card.type === "trap") {
      if (inHand || c.faceUp || c.enteredTurn >= this.turn) return false;
    } else {
      const quick = card.subtype === "quickplay";
      if (c.faceUp) return false;
      if (!quick) {
        if (!(mainSpeed && myTurn && inMain && this.chain.length === 0)) return false;
      } else if (inHand) {
        if (!myTurn) return false;
      } else if (c.enteredTurn >= this.turn) return false;
    }
    if (card.subtype === "continuous") return true;
    if (card.type === "spell" && card.subtype === "equip") return this.equipTargets(card).length > 0;
    const e = card.effects.find((x): x is TriggerEffect => x.kind === "trigger");
    if (!e) return false;
    const ev = this.matchingEvent(e.trigger, p.id, events);
    if (ev === undefined) return false;
    if (!this.canPay(p, c, e.cost)) return false;
    return this.firstActionPossible(e, c, p.id, ev);
  }

  private equipTargets(card: Card): Inst[] {
    const filter = card.type === "spell" ? card.equipFilter : undefined;
    return this.alive().flatMap((q) => q.monsters.filter((m): m is Inst => !!m && m.faceUp && this.matches(m, filter, null)));
  }

  /** Sự kiện khớp điều kiện kích hoạt của Spell/Trap: null = không cần sự kiện, undefined = không khớp. */
  private matchingEvent(t: Trigger, me: string, events: GameEvent[]): GameEvent | null | undefined {
    switch (t.when) {
      case "activate":
        return null;
      case "oppAttack":
        return events.find(
          (e) =>
            e.t === "attack" &&
            e.player === me &&
            e.attacker.controller !== me &&
            (t.by !== "opposite" || this.opposite(me)?.id === e.attacker.controller),
        );
      case "oppNormalSummon":
        return events.find(
          (e) => e.t === "summon" && e.kind === "normal" && e.player !== me && e.inst.zone === "monster" && (t.minAtk == null || this.atk(e.inst) >= t.minAtk),
        );
      case "oppSpecialSummon":
        return events.find((e) => e.t === "summon" && (e.kind === "special" || e.kind === "fusion") && e.player !== me && e.inst.zone === "monster");
      case "oppSummon":
        return events.find((e) => e.t === "summon" && e.kind !== "flip" && e.player !== me && e.inst.zone === "monster");
      case "allyDestroyedByBattle":
        return events.find((e) => e.t === "destroyed" && e.byBattle && e.controller === me);
      case "cardActivated": {
        const top = this.chain[this.chain.length - 1];
        if (!top || top.kind === "effect" || top.negated) return undefined;
        if (top.ctx.source.card.type !== t.type) return undefined;
        if (t.byOpp && top.ctx.controller === me) return undefined;
        if (t.battleOnly && this.phase !== "battle") return undefined;
        return null;
      }
      default:
        return undefined;
    }
  }

  private firstActionPossible(e: TriggerEffect, src: Inst, controller: string, event: GameEvent | null): boolean {
    const a = e.actions[0];
    if (!a) return true;
    const opps = this.opponents(controller);
    const ctxFor = (opp: string | null): Ctx => ({
      source: src,
      controller,
      effect: e,
      effectIndex: 0,
      opp,
      event,
      last: [],
      lastDestroyed: [],
      equipTarget: null,
    });
    if (this.usesOpp(e)) return opps.some((o) => this.actionPossible(a, ctxFor(o.id)));
    return this.actionPossible(a, ctxFor(null));
  }

  private usesOpp(e: TriggerEffect): boolean {
    const json = JSON.stringify(e.actions);
    return json.includes('"oneOpp"') || e.actions.some((a) => (a.do === "damage" || a.do === "discardRandom") && a.player === "oneOpp");
  }

  private actionPossible(a: Action, ctx: Ctx): boolean {
    const me = this.P(ctx.controller);
    switch (a.do) {
      case "draw":
        return me.deck.length >= a.n;
      case "discard":
        return me.hand.filter((c) => c !== ctx.source).length > 0;
      case "search":
        return me.deck.some((c) => this.queryMatches(c, a.what, me));
      case "recover":
        return me.gy.some((c) => this.queryMatches(c, a.what, me));
      case "discardRandom":
        return this.refPlayers(a.player, ctx).some((p) => p.hand.length > 0);
      case "destroy":
      case "bounce":
      case "banish":
      case "stat":
      case "position":
      case "grant":
        return this.candidates(a.target, ctx, a.do).length > 0 || this.contextTarget(a.target);
      case "specialSummon":
        return this.freeMonsterZones(me) > 0 && this.summonSources(a.from, me, ctx.source).some((c) => this.matches(c, a.filter, null));
      case "lookTop":
      case "mill":
        return me.deck.length > 0;
      case "discardChosen":
        return this.refPlayers(a.player, ctx).some((p) => p.hand.length > 0);
      case "control":
        return this.freeMonsterZones(me) > 0 && this.candidates(a.target, ctx, a.do).length > 0;
      case "zeroAtk":
        return this.candidates(a.target, ctx, "stat").length > 0 || this.contextTarget(a.target);
      case "negateActivation":
        return this.chain.length > 0;
      case "token":
        return this.freeMonsterZones(me) > 0;
      case "fusion":
        return this.fusionChoices(me, a).length > 0;
      case "negateAttack":
      case "redirect":
        return this.battle !== null;
      default:
        return true;
    }
  }

  private contextTarget(t: Target): boolean {
    return t.kind === "this" || t.kind === "equipped" || t.kind === "attacker" || t.kind === "summoned" || t.kind === "battled" || t.kind === "same";
  }

  /** Kích hoạt lá bài hoặc hiệu ứng: trả chi phí, chọn đối thủ, đặt vào chain. */
  private *activate(p: Player, c: Inst, effectIndex: number, events: GameEvent[]): Gen {
    const link = yield* this.makeLink(p, c, effectIndex, events);
    if (!link) return;
    yield* this.runChain([link], events, p.id);
    yield* this.flush(p.id, false);
  }

  private *makeLink(p: Player, c: Inst, effectIndex: number, events: GameEvent[]): Gen<Link | null> {
    const card = c.card;
    if (card.type === "spell" || card.type === "trap") {
      if (c.zone === "hand") {
        if (!this.placeST(c, p, true)) return null;
      } else {
        c.faceUp = true;
      }
      this.log_("activate", { player: p.id, cardId: card.id, uid: c.uid });
      const base: Ctx = {
        source: c,
        controller: p.id,
        effect: { kind: "trigger", trigger: { when: "activate" }, actions: [] },
        effectIndex: 0,
        opp: null,
        event: null,
        last: [],
        lastDestroyed: [],
        equipTarget: null,
      };
      if (card.subtype === "continuous") {
        // Duy trì có điều kiện (vd: Đồng Xu Định Mệnh) kích hoạt đúng lúc thì dùng hiệu ứng ngay.
        for (const e of card.effects) {
          if (e.kind !== "trigger" || e.trigger.when === "standby" || e.trigger.when === "activate") continue;
          const ev = this.matchingEvent(e.trigger, p.id, events);
          if (ev) return { ctx: { ...base, effect: e, event: ev }, kind: "continuousRun" };
        }
        return { ctx: base, kind: "continuous" };
      }
      if (card.type === "spell" && card.subtype === "equip") {
        const [t] = yield* this.chooseCards(p.id, "equipTarget", this.equipTargets(card), 1, card.id);
        return { ctx: { ...base, equipTarget: t ?? null }, kind: "card" };
      }
      const e = card.effects.find((x): x is TriggerEffect => x.kind === "trigger")!;
      const ev = this.matchingEvent(e.trigger, p.id, events) ?? null;
      const ctx: Ctx = { ...base, effect: e, event: ev };
      if (e.trigger.when === "cardActivated") ctx.negates = this.chain[this.chain.length - 1] ?? null;
      yield* this.payCost(p, c, e.cost);
      if (this.usesOpp(e)) ctx.opp = (yield* this.chooseOppFor(p, ctx))?.id ?? null;
      return { ctx, kind: "card" };
    }
    // Hiệu ứng quái (Main Phase).
    const e = card.effects[effectIndex];
    if (!e || e.kind !== "trigger") return null;
    if (e.oncePerTurn) c.used.set(effectIndex, this.turn);
    this.log_("activate", { player: p.id, cardId: this.name(c), uid: c.uid });
    const ctx: Ctx = { source: c, controller: p.id, effect: e, effectIndex, opp: null, event: null, last: [], lastDestroyed: [], equipTarget: null };
    yield* this.payCost(p, c, e.cost);
    if (this.usesOpp(e)) ctx.opp = (yield* this.chooseOppFor(p, ctx))?.id ?? null;
    return { ctx, kind: "effect" };
  }

  /** Chọn 1 đối thủ cho hiệu ứng; ưu tiên đối thủ mà hiệu ứng đầu tiên làm được gì đó. */
  private *chooseOppFor(p: Player, ctx: Ctx): Gen<Player | null> {
    const opps = this.opponents(p.id);
    const first = ctx.effect.actions[0];
    const useful = first ? opps.filter((o) => this.actionPossible(first, { ...ctx, opp: o.id })) : opps;
    return yield* this.choosePlayer(p.id, useful.length ? useful : opps, this.name(ctx.source));
  }

  // ---------- Chain và lượt phản ứng ----------

  /** Xử lý các sự kiện đang chờ: hiệu ứng tự kích hoạt và lượt phản ứng. */
  private *flush(actor: string, window: boolean): Gen {
    for (let guard = 0; guard < 200 && this.pending.length > 0; guard++) {
      const events = this.pending.splice(0);
      this.burnOnSummon(events);
      this.checkDeaths();
      const links = yield* this.collectTriggers(events);
      const opens =
        window ||
        links.length > 0 ||
        events.some((e) => (e.t === "summon" && e.kind !== "flip") || (e.t === "destroyed" && e.byBattle));
      window = false;
      if (opens) yield* this.runChain(links, events, actor);
    }
  }

  /** Lưới Điện Cao Thế: đối thủ Triệu hồi quái thì mất LP. */
  private burnOnSummon(events: GameEvent[]): void {
    for (const ev of events) {
      if (ev.t !== "summon" || ev.kind === "flip") continue;
      const victim = this.player(ev.player);
      if (!victim || victim.eliminated) continue;
      for (const p of this.opponents(victim.id)) {
        for (const s of p.st) {
          const n = s && s.faceUp ? passiveN(s.card, "burnOppSummon") : 0;
          if (n > 0) {
            this.log_("burn", { player: victim.id, cardId: s!.card.id, value: n });
            this.changeLp(victim, -n);
          }
        }
      }
    }
  }

  /** Hiệu ứng quái tự kích hoạt (và Spell/Trap ngửa có hiệu ứng Standby). */
  private *collectTriggers(events: GameEvent[]): Gen<Link[]> {
    const links: Link[] = [];
    const order = [this.turnPlayer, ...this.orderAfter(this.turnPlayer.id).filter((p) => p !== this.turnPlayer)];
    for (const owner of order) {
      if (owner.eliminated) continue;
      for (const ev of events) {
        for (const src of this.triggerSources(owner, ev)) {
          for (let k = 0; k < src.card.effects.length; k++) {
            const e = src.card.effects[k];
            if (e.kind !== "trigger" || !this.triggered(e.trigger, src, ev, owner.id)) continue;
            if (e.oncePerTurn && src.used.get(k) === this.turn) continue;
            if (!this.canPay(owner, src, e.cost)) continue;
            const ctx = this.triggerCtx(src, owner.id, e, k, ev);
            if (!this.firstActionPossibleCtx(e, ctx)) continue;
            const optional = !!e.oncePerTurn || !!e.cost;
            if (optional && !(yield* this.yesNo(owner.id, "optional", this.name(src)))) continue;
            if (e.oncePerTurn) src.used.set(k, this.turn);
            this.log_("trigger", { player: owner.id, cardId: this.name(src), uid: src.uid });
            yield* this.payCost(owner, src, e.cost);
            if (this.usesOpp(e)) ctx.opp = (yield* this.chooseOppFor(owner, ctx))?.id ?? null;
            links.push({ ctx, kind: "effect" });
          }
        }
      }
    }
    return links;
  }

  private firstActionPossibleCtx(e: TriggerEffect, ctx: Ctx): boolean {
    const a = e.actions[0];
    if (!a) return true;
    if (this.usesOpp(e)) return this.opponents(ctx.controller).some((o) => this.actionPossible(a, { ...ctx, opp: o.id }));
    return this.actionPossible(a, ctx);
  }

  /** Những lá của người này có thể bị sự kiện kích hoạt. */
  private triggerSources(p: Player, ev: GameEvent): Inst[] {
    const field = [...p.monsters, ...p.st].filter((x): x is Inst => !!x && x.faceUp);
    if (ev.t === "destroyed" && ev.controller === p.id && !field.includes(ev.inst) && ev.inst.zone !== "gone") field.push(ev.inst);
    if (ev.t === "flip" && ev.inst.controller === p.id && !field.includes(ev.inst)) field.push(ev.inst);
    if (ev.t === "destroyed" && ev.inst.zone === "gone" && ev.controller === p.id) field.push(ev.inst);
    if (ev.t === "discarded" && ev.inst.owner === p.id && ev.inst.zone === "gy") field.push(ev.inst);
    return field;
  }

  private triggered(t: Trigger, src: Inst, ev: GameEvent, owner: string): boolean {
    const onField = src.zone === "monster" && src.faceUp;
    switch (t.when) {
      case "normalSummon":
        return ev.t === "summon" && ev.kind === "normal" && ev.inst === src && (!t.tributeAttr || src.tributedAttrs.includes(t.tributeAttr));
      case "fusionSummon":
        return ev.t === "summon" && ev.kind === "fusion" && ev.inst === src;
      case "specialSummon":
        return ev.t === "summon" && (ev.kind === "special" || ev.kind === "fusion") && ev.inst === src;
      case "summon":
        return ev.t === "summon" && ev.kind !== "flip" && ev.inst === src;
      case "flip":
        return ev.t === "flip" && ev.inst === src;
      case "destroyed":
        return ev.t === "destroyed" && ev.inst === src;
      case "destroyedByBattle":
        return ev.t === "destroyed" && ev.byBattle && ev.inst === src;
      case "destroysByBattle":
        return ev.t === "destroyed" && ev.byBattle && ev.other === src && onField;
      case "battleDamage":
        return ev.t === "battleDamage" && ev.inst === src && onField;
      case "attacks":
        return ev.t === "attack" && ev.attacker === src && onField;
      case "attacked":
        return ev.t === "attack" && ev.target === src;
      case "allyAttacked":
        return ev.t === "attack" && onField && !!ev.target && ev.target !== src && ev.target.controller === owner;
      case "standby":
        return ev.t === "standby" && ev.player === owner && src.faceUp && (src.zone === "monster" || src.zone === "st");
      case "discarded":
        return ev.t === "discarded" && ev.inst === src;
      case "oppAttack":
        // Chỉ Trap Duy trì đang ngửa (Trap thường kích hoạt bằng tay).
        return (
          ev.t === "attack" &&
          src.zone === "st" &&
          src.faceUp &&
          src.card.type === "trap" &&
          src.card.subtype === "continuous" &&
          ev.player === owner &&
          ev.attacker.controller !== owner &&
          (t.by !== "opposite" || this.opposite(owner)?.id === ev.attacker.controller)
        );
      default:
        return false;
    }
  }

  private triggerCtx(src: Inst, controller: string, e: TriggerEffect, k: number, ev: GameEvent): Ctx {
    return { source: src, controller, effect: e, effectIndex: k, opp: null, event: ev, last: [], lastDestroyed: [], equipTarget: null };
  }

  /** Các lá người này có thể dùng để phản ứng lúc này. */
  respondOptions(p: Player, events: GameEvent[]): PromptOption[] {
    const opts: PromptOption[] = [];
    const cards = [...p.st.filter((x): x is Inst => !!x && !x.faceUp), ...p.hand.filter((c) => c.card.type === "spell" && c.card.subtype === "quickplay")];
    for (const c of cards) {
      if (this.canActivateCard(p, c, events, false)) opts.push({ id: `act:${c.uid}:0`, act: "activate", uid: c.uid, effect: 0 });
    }
    return opts;
  }

  /** Chỉ hỏi phản ứng khi thật sự có lá dùng được (không hỏi thừa mỗi lần). */
  private shouldAsk(opts: PromptOption[]): boolean {
    return opts.length > 0;
  }

  /** Đặt các mắt xích vào chain, hỏi phản ứng, rồi chạy ngược từ mắt xích cuối. */
  private *runChain(links: Link[], events: GameEvent[], actor: string): Gen {
    const base = this.chain.length;
    this.chain.push(...links);
    let last = links.length ? links[links.length - 1].ctx.controller : actor;
    let passes = 0;
    for (let guard = 0; guard < 200; guard++) {
      const order = this.orderAfter(last);
      const total = order.length;
      if (passes >= total || total === 0) break;
      let reacted = false;
      for (const p of order) {
        const opts = this.respondOptions(p, events);
        if (!this.shouldAsk(opts)) {
          passes++;
        } else {
          const [id] = yield* this.ask(p.id, "respond", [...opts, { id: "pass", act: "pass" }], 1, 1, "respond");
          if (id === "pass") passes++;
          else {
            const uid = id.split(":")[1];
            const c = this.ownInst(p, uid);
            const link = c ? yield* this.makeLink(p, c, 0, events) : null;
            if (link) {
              this.chain.push(link);
              last = p.id;
              passes = 0;
              reacted = true;
              break;
            }
            passes++;
          }
        }
        if (passes >= total) break;
      }
      if (!reacted && passes >= total) break;
    }
    // Chạy ngược.
    while (this.chain.length > base) {
      const link = this.chain.pop()!;
      yield* this.resolve(link);
      this.checkDeaths();
    }
  }

  private *resolve(link: Link): Gen {
    const { ctx } = link;
    const src = ctx.source;
    const controller = this.P(ctx.controller);
    if (controller.eliminated) return;
    if (link.negated) {
      if (link.kind !== "effect" && (src.zone === "st" || src.zone === "monster")) this.moveTo(src, "gy");
      return;
    }
    if (link.kind === "continuous") return;
    if (src.card.type === "spell" && src.card.subtype === "equip") {
      const t = ctx.equipTarget;
      if (src.zone === "st" && t && t.zone === "monster" && t.faceUp) {
        src.equippedTo = t.uid;
        this.log_("equip", { player: controller.id, cardId: src.card.id, target: this.name(t) });
      } else if (src.zone === "st") this.moveTo(src, "gy");
      return;
    }
    for (const a of ctx.effect.actions) {
      if (controller.eliminated) break;
      yield* this.runAction(a, ctx);
    }
    if (link.kind === "card" && src.zone === "st") this.moveTo(src, "gy");
  }

  // ---------- Thực hiện từng hành động ----------

  private sidePlayers(side: Side, controller: string, opp: string | null): Player[] {
    switch (side) {
      case "you":
        return [this.P(controller)].filter((p) => !p.eliminated);
      case "oneOpp":
        return opp ? [this.P(opp)].filter((p) => !p.eliminated) : [];
      case "opposite": {
        const o = this.opposite(controller);
        return o ? [o] : [];
      }
      case "allOpp":
        return this.opponents(controller);
      case "anyone":
      case "everyone":
        return this.alive();
    }
  }

  private refPlayers(ref: PlayerRef, ctx: Ctx): Player[] {
    const ev = ctx.event;
    switch (ref) {
      case "you":
      case "oneOpp":
      case "opposite":
      case "allOpp":
        return this.sidePlayers(ref, ctx.controller, ctx.opp);
      case "battledController": {
        const other = this.battledOf(ctx);
        return other ? [this.P(other.controller)].filter((p) => !p.eliminated) : [];
      }
      case "attackerController": {
        const atk = this.attackerOf(ctx);
        return atk ? [this.P(atk.controller)].filter((p) => !p.eliminated) : [];
      }
      case "damaged":
        return ev?.t === "battleDamage" ? [this.P(ev.damaged)].filter((p) => !p.eliminated) : [];
    }
  }

  private battledOf(ctx: Ctx): Inst | null {
    const ev = ctx.event;
    if (ev?.t === "destroyed") return ev.inst === ctx.source ? ev.other : ev.inst;
    return null;
  }

  private attackerOf(ctx: Ctx): Inst | null {
    const ev = ctx.event;
    if (ev?.t === "attack") return ev.attacker;
    if (ev?.t === "destroyed" && ev.byBattle) return ev.other;
    return this.battle?.attacker ?? null;
  }

  /** Các lá có thể chọn cho một mục tiêu. */
  private candidates(t: Target, ctx: Ctx, why: Action["do"]): Inst[] {
    const fromSpell = ctx.source.card.type === "spell" || ctx.source.card.type === "trap";
    const ok = (m: Inst) => !(why === "destroy" && fromSpell && this.has(m, "stImmune"));
    switch (t.kind) {
      case "monster":
        return this.sidePlayers(t.side, ctx.controller, ctx.opp)
          .flatMap((p) => p.monsters.filter((m): m is Inst => !!m))
          .filter((m) => this.matches(m, t.filter, ctx.source) && ok(m))
          .filter((m) => why !== "stat" || m.faceUp)
          .filter((m) => why !== "grant" || m.faceUp);
      case "spellTrap":
        return this.sidePlayers(t.side, ctx.controller, ctx.opp)
          .flatMap((p) => p.st.filter((s): s is Inst => !!s))
          .filter((s) => s !== ctx.source && (!t.faceDown || !s.faceUp));
      case "card":
        return this.sidePlayers(t.side, ctx.controller, ctx.opp)
          .flatMap((p) => [...p.monsters, ...p.st].filter((x): x is Inst => !!x))
          .filter((x) => x !== ctx.source && (x.zone !== "monster" || ok(x)));
      default:
        return [];
    }
  }

  private *pick(t: Target, ctx: Ctx, why: Action["do"]): Gen<Inst[]> {
    const onField = (i: Inst | null | undefined): Inst[] => (i && (i.zone === "monster" || i.zone === "st") ? [i] : []);
    switch (t.kind) {
      case "this":
        return onField(ctx.source);
      case "equipped":
        return onField(ctx.source.equippedTo ? this.findInst(ctx.source.equippedTo) : null);
      case "battled":
        return onField(this.battledOf(ctx));
      case "attacker":
        return onField(this.attackerOf(ctx));
      case "summoned":
        return ctx.event?.t === "summon" ? onField(ctx.event.inst) : [];
      case "same":
        return ctx.last.filter((i) => i.zone === "monster" || i.zone === "st");
      default: {
        const cands = this.candidates(t, ctx, why);
        if (t.count === "all") return cands;
        if (t.kind === "monster" && t.upTo) {
          if (cands.length === 0) return [];
          const options: PromptOption[] = cands.map((c) => ({ id: c.uid, act: "card", uid: c.uid }));
          const ids = yield* this.ask(ctx.controller, "target", options, 0, t.count, "choose", { ...(this.name(ctx.source) ? { cardId: this.name(ctx.source) } : {}), n: t.count });
          return ids.map((id) => cands.find((c) => c.uid === id)!).filter(Boolean);
        }
        return yield* this.chooseCards(ctx.controller, "target", cands, t.count, this.name(ctx.source), false);
      }
    }
  }

  private *runAction(a: Action, ctx: Ctx): Gen {
    const me = this.P(ctx.controller);
    const srcName = this.name(ctx.source);
    switch (a.do) {
      case "draw":
        this.drawCards(me, a.n);
        return;
      case "discard": {
        const out = yield* this.chooseCards(me.id, "discard", me.hand, a.n, srcName);
        for (const c of out) this.discardCard(c);
        return;
      }
      case "search": {
        const [c] = yield* this.chooseCards(me.id, "search", me.deck.filter((x) => this.queryMatches(x, a.what, me)), 1, srcName);
        if (c) {
          this.moveTo(c, "hand");
          this.log_("search", { player: me.id, cardId: this.name(c) });
        }
        me.deck = this.shuffle(me.deck);
        return;
      }
      case "recover": {
        const [c] = yield* this.chooseCards(me.id, "recover", me.gy.filter((x) => this.queryMatches(x, a.what, me)), 1, srcName);
        if (c) {
          this.moveTo(c, "hand");
          this.log_("recover", { player: me.id, cardId: this.name(c) });
        }
        return;
      }
      case "discardRandom":
        for (const p of this.refPlayers(a.player, ctx)) {
          const c = p.hand[Math.floor(this.rng() * p.hand.length)];
          if (!c) continue;
          this.discardCard(c);
        }
        return;
      case "damage": {
        for (const p of this.refPlayers(a.player, ctx)) {
          let n = a.n;
          if (a.per === "roll") n *= ctx.roll ?? 0;
          else if (a.per === "hand") n *= p.hand.length;
          else if (a.per === "attackerAtk") {
            const atk = this.attackerOf(ctx);
            n *= atk && atk.zone === "monster" ? this.atk(atk) : 0;
          }
          if (n > 0) this.changeLp(p, -n);
        }
        this.checkDeaths();
        return;
      }
      case "heal":
        this.changeLp(me, a.n);
        return;
      case "destroy": {
        const targets = yield* this.pick(a.target, ctx, "destroy");
        ctx.last = targets;
        ctx.lastDestroyed = [];
        for (const t of targets) {
          const info = { inst: t, atk: t.zone === "monster" ? this.atk(t) : 0, controller: t.controller, faceUpMonster: t.zone === "monster" && t.faceUp };
          if (this.destroy(t, ctx.source, false, null)) ctx.lastDestroyed.push(info);
        }
        return;
      }
      case "bounce": {
        const targets = yield* this.pick(a.target, ctx, "bounce");
        ctx.last = targets;
        ctx.lastCtrl = targets.map((t) => t.controller);
        for (const t of targets) {
          this.log_("bounce", { player: t.controller, cardId: t.faceUp ? this.name(t) : undefined });
          this.moveTo(t, "hand");
        }
        return;
      }
      case "banish": {
        const targets = yield* this.pick(a.target, ctx, "banish");
        ctx.last = targets;
        for (const t of targets) {
          this.log_("banish", { player: t.controller, cardId: this.name(t) });
          this.moveTo(t, "banished");
        }
        return;
      }
      case "stat": {
        const targets = (yield* this.pick(a.target, ctx, "stat")).filter((t) => t.zone === "monster" && t.faceUp);
        ctx.last = targets;
        for (const t of targets) {
          t.mods.push({ atk: a.atk ?? 0, def: a.def ?? 0, until: a.until });
          this.log_("stat", { player: t.controller, cardId: this.name(t), value: a.atk ?? a.def ?? 0 });
        }
        return;
      }
      case "position": {
        const targets = (yield* this.pick(a.target, ctx, "position")).filter((t) => t.zone === "monster");
        ctx.last = targets;
        for (const t of targets) this.setPosition(t, a.to);
        return;
      }
      case "grant": {
        const targets = (yield* this.pick(a.target, ctx, "grant")).filter((t) => t.zone === "monster" && t.faceUp);
        ctx.last = targets;
        for (const t of targets) t.grants.push(a.ability);
        return;
      }
      case "specialSummon": {
        if (this.freeMonsterZones(me) === 0) return;
        const pool = this.summonSources(a.from, me, ctx.source).filter((c) => this.matches(c, a.filter, null));
        const n = Math.min(a.count ?? 1, this.freeMonsterZones(me));
        const picked = yield* this.chooseCards(me.id, "summonCard", pool, n, srcName);
        ctx.last = [];
        let fromDeck = false;
        for (const c of picked) {
          if (this.freeMonsterZones(me) === 0) break;
          const pos = a.position ?? (yield* this.choosePosition(me.id, this.name(c)));
          fromDeck ||= c.zone === "deck";
          this.placeMonster(c, me, true, pos);
          this.log_("specialSummon", { player: me.id, cardId: this.name(c), uid: c.uid });
          this.pending.push({ t: "summon", kind: "special", inst: c, player: me.id });
          ctx.last.push(c);
        }
        if (fromDeck) me.deck = this.shuffle(me.deck);
        return;
      }
      case "token": {
        const n = Math.min(a.count, this.freeMonsterZones(me));
        for (let k = 0; k < n; k++) {
          const card: MonsterCard = {
            id: "token",
            type: "monster",
            name: { vi: a.name, en: a.name },
            game: "genshin",
            attribute: a.attribute,
            level: a.level,
            atk: a.atk,
            def: a.def,
            effects: [],
          };
          const t = this.makeInst(card, me.id, "hand", true);
          this.placeMonster(t, me, true, a.position);
          this.pending.push({ t: "summon", kind: "special", inst: t, player: me.id });
        }
        if (n > 0) this.log_("token", { player: me.id, target: a.name, value: n });
        return;
      }
      case "fusion": {
        const f = yield* this.fusion(me, a, srcName);
        ctx.last = f ? [f] : [];
        return;
      }
      case "burnIfMonster": {
        for (const d of ctx.lastDestroyed) {
          if (!d.faceUpMonster || d.atk <= 0) continue;
          const p = this.player(d.controller);
          if (p) this.changeLp(p, -d.atk);
        }
        this.checkDeaths();
        return;
      }
      case "negateAttack":
        if (this.battle) {
          this.battle.negated = true;
          this.log_("negateAttack", { player: me.id });
        }
        return;
      case "redirect":
        if (this.battle && ctx.source.zone === "monster" && ctx.source.faceUp) {
          this.battle.target = ctx.source;
          this.battle.player = ctx.source.controller;
          this.log_("redirect", { player: me.id, cardId: srcName });
        }
        return;
      case "roll": {
        ctx.roll = 1 + Math.floor(this.rng() * (a.coin ? 2 : 6));
        this.log_(a.coin ? "coin" : "roll", { player: me.id, cardId: srcName, value: ctx.roll });
        return;
      }
      case "onRoll":
        if (ctx.roll != null && a.values.includes(ctx.roll)) for (const x of a.actions) yield* this.runAction(x, ctx);
        return;
      case "ifWasMine":
        if (ctx.lastCtrl?.includes(me.id)) for (const x of a.actions) yield* this.runAction(x, ctx);
        return;
      case "lookTop": {
        const top = me.deck.slice(0, a.n);
        if (top.length === 0) return;
        const [c] = yield* this.chooseCards(me.id, "lookTop", top, 1, srcName);
        if (c) {
          this.moveTo(c, "hand");
          this.log_("search", { player: me.id, cardId: this.name(c) });
        }
        for (const x of top) if (x !== c) this.moveTo(x, "gy");
        this.log_("mill", { player: me.id, value: top.length - (c ? 1 : 0) });
        return;
      }
      case "mill": {
        const top = me.deck.slice(0, a.n);
        let monsters = 0;
        for (const x of top) {
          if (isMonsterCard(x.card)) monsters++;
          this.moveTo(x, "gy");
        }
        this.log_("mill", { player: me.id, value: top.length });
        const src = ctx.source;
        if (a.atkPerMonster && monsters > 0 && src.zone === "monster" && src.faceUp) {
          src.mods.push({ atk: a.atkPerMonster * monsters, def: 0, until: "field" });
          this.log_("stat", { player: src.controller, cardId: srcName, value: a.atkPerMonster * monsters });
        }
        return;
      }
      case "discardChosen":
        for (const p of this.refPlayers(a.player, ctx)) {
          if (p.hand.length === 0) continue;
          const [c] = yield* this.chooseCards(me.id, "handDiscard", p.hand, 1, srcName, true);
          if (c) this.discardCard(c);
        }
        return;
      case "control": {
        const targets = (yield* this.pick(a.target, ctx, "control")).filter((t) => t.zone === "monster" && t.controller !== me.id);
        ctx.last = [];
        for (const t of targets) {
          if (this.freeMonsterZones(me) === 0) break;
          const from = t.borrowedFrom ?? t.controller;
          const faceUp = t.faceUp;
          const pos = t.position;
          this.placeMonster(t, me, faceUp, pos);
          t.borrowedFrom = from;
          t.summonedThisTurn = false;
          this.log_("control", { player: me.id, cardId: faceUp ? this.name(t) : undefined, target: from });
          ctx.last.push(t);
        }
        return;
      }
      case "reshuffle": {
        const counts = this.alive().map((p) => [p, p.hand.length] as const);
        for (const [p] of counts) for (const c of [...p.hand]) this.discardCard(c);
        this.log_("reshuffle", { player: me.id });
        for (const [p, n] of counts) if (!p.eliminated) this.drawCards(p, n);
        return;
      }
      case "negateActivation": {
        const target = ctx.negates;
        if (!target || target.negated || !this.chain.includes(target)) return;
        target.negated = true;
        const src = target.ctx.source;
        this.log_("negate", { player: me.id, cardId: src.card.id });
        if (src.zone === "st") this.destroy(src, ctx.source, false, null);
        return;
      }
      case "shield":
        me.shieldTurn = this.turn;
        this.log_("shield", { player: me.id });
        return;
      case "noNormalSummon":
        me.normalSummonedTurn = this.turn;
        return;
      case "upkeep": {
        const src = ctx.source;
        if (src.zone !== "st" && src.zone !== "monster") return;
        const pay = me.lp > a.lp && (yield* this.yesNo(me.id, "upkeep", src.card.id));
        if (pay) this.changeLp(me, -a.lp);
        else this.destroy(src, null, false, null);
        return;
      }
      case "zeroAtk": {
        const targets = (yield* this.pick(a.target, ctx, "stat")).filter((t) => t.zone === "monster" && t.faceUp);
        ctx.last = targets;
        for (const t of targets) {
          const cur = this.atk(t);
          t.mods.push({ atk: -cur, def: 0, until: a.until });
          this.log_("stat", { player: t.controller, cardId: this.name(t), value: -cur });
        }
        return;
      }
    }
  }

  private setPosition(t: Inst, to: "atk" | "def" | "switch" | "down"): void {
    if (to === "down") {
      // Úp quái: mất chỉ số cộng thêm, lá trang bị rơi xuống mộ; phải lật lại mới dùng hiệu ứng.
      const wasUp = t.faceUp;
      const name = wasUp ? this.name(t) : undefined;
      t.mods = [];
      t.grants = [];
      for (const p of this.players) for (const s of p.st) if (s && s.equippedTo === t.uid) this.moveTo(s, "gy");
      t.faceUp = false;
      t.position = "def";
      t.positionChangedTurn = this.turn;
      this.log_("setDown", { player: t.controller, cardId: name });
      return;
    }
    const target = to === "switch" ? (t.position === "atk" ? "def" : "atk") : to;
    if (!t.faceUp && target === "atk") {
      t.faceUp = true;
      t.position = "atk";
      this.pending.push({ t: "flip", inst: t });
    } else {
      t.position = target;
    }
    this.log_("position", { player: t.controller, cardId: t.faceUp ? this.name(t) : undefined, target: t.position });
  }

  private summonSources(from: SummonFrom, me: Player, src: Inst): Inst[] {
    if (from === "this") return (src.zone === "gy" || src.zone === "hand") && isMonsterCard(src.card) ? [src] : [];
    const list: Inst[] = [];
    if (from === "hand" || from === "handOrGy") list.push(...me.hand);
    if (from === "gy" || from === "handOrGy" || from === "gyOrDeck") list.push(...me.gy);
    if (from === "deck" || from === "gyOrDeck") list.push(...me.deck);
    if (from === "anyGy") for (const p of this.players) list.push(...p.gy);
    return list.filter((c) => c !== src && isMonsterCard(c.card) && (c.zone !== "deck" || c.card.type === "monster"));
  }

  /** Phá hủy 1 lá. Trả về true nếu lá thật sự bị phá hủy. */
  private destroy(t: Inst, by: Inst | null, byBattle: boolean, other: Inst | null): boolean {
    if (t.zone !== "monster" && t.zone !== "st") return false;
    if (t.zone === "monster" && !byBattle && by && (by.card.type === "spell" || by.card.type === "trap") && this.has(t, "stImmune")) return false;
    const controller = t.controller;
    this.log_("destroy", { player: controller, cardId: this.name(t), uid: t.uid });
    this.moveTo(t, "gy");
    this.pending.push({ t: "destroyed", inst: t, controller, byBattle, other });
    return true;
  }

  // ---------- Fusion ----------

  private materialPool(me: Player, a: Extract<Action, { do: "fusion" }>): Inst[] {
    const pool: Inst[] = [];
    if (a.from.includes("hand")) pool.push(...me.hand.filter((c) => c.card.type === "monster"));
    if (a.from.includes("field")) pool.push(...me.monsters.filter((m): m is Inst => !!m));
    if (a.from.includes("deck")) pool.push(...me.deck.filter((c) => c.card.type === "monster"));
    if (a.banishGy) pool.push(...me.gy.filter((c) => isMonsterCard(c.card)));
    return pool;
  }

  private fitsMaterial(m: Inst, mat: FusionMaterial): boolean {
    if (!isMonsterCard(m.card)) return false;
    if ("name" in mat) return !m.token && (m.card.name.en === mat.name || m.card.effects.some((e) => e.kind === "static" && e.ability === "fusionSubstitute"));
    const f = mat.filter;
    // Nguyên liệu là bài của chính mình nên xét được cả quái úp.
    const c = m.card;
    if (f.attribute && c.attribute !== f.attribute) return false;
    if (f.game && (m.token || c.game !== f.game)) return false;
    if (f.name && c.name.en !== f.name) return false;
    if (f.maxLevel != null && c.level > f.maxLevel) return false;
    if (f.minLevel != null && c.level < f.minLevel) return false;
    return true;
  }

  /** Có xếp được nguyên liệu cho các ô còn lại không. */
  private assignable(mats: FusionMaterial[], pool: Inst[], used: Inst[], me: Player): boolean {
    const k = used.length;
    if (k === mats.length) return this.freeMonsterZones(me) > 0 || used.some((u) => u.zone === "monster");
    return pool.some((c) => !used.includes(c) && this.fitsMaterial(c, mats[k]) && this.assignable(mats, pool, [...used, c], me));
  }

  private fusionChoices(me: Player, a: Extract<Action, { do: "fusion" }>): Inst[] {
    const pool = this.materialPool(me, a);
    return me.extra.filter((f) => {
      const card = f.card;
      if (card.type !== "fusion") return false;
      if (a.game && card.game !== a.game) return false;
      return this.assignable(card.materials, pool, [], me);
    });
  }

  private *fusion(me: Player, a: Extract<Action, { do: "fusion" }>, srcName: string | undefined): Gen<Inst | null> {
    const choices = this.fusionChoices(me, a);
    const [f] = yield* this.chooseCards(me.id, "fusionMonster", choices, 1, srcName);
    if (!f || f.card.type !== "fusion") return null;
    const mats = f.card.materials;
    const pool = this.materialPool(me, a);
    const used: Inst[] = [];
    for (let k = 0; k < mats.length; k++) {
      const cands = pool.filter((c) => !used.includes(c) && this.fitsMaterial(c, mats[k]) && this.assignable(mats, pool, [...used, c], me));
      const [m] = yield* this.chooseCards(me.id, "fusionMaterial", cands, 1, this.name(f));
      if (!m) return null;
      used.push(m);
    }
    for (const m of used) {
      if (m.zone === "gy") this.moveTo(m, "banished");
      else {
        const fromDeck = m.zone === "deck";
        this.moveTo(m, "gy");
        if (fromDeck) me.deck = this.shuffle(me.deck);
      }
    }
    if (!this.placeMonster(f, me, true, "atk")) return null;
    this.log_("fusion", { player: me.id, cardId: this.name(f), uid: f.uid });
    this.pending.push({ t: "summon", kind: "fusion", inst: f, player: me.id });
    return f;
  }

  // ---------- Battle Phase ----------

  canAttack(m: Inst): boolean {
    if (m.zone !== "monster" || !m.faceUp || m.position !== "atk") return false;
    if (this.has(m, "cannotAttack")) return false;
    if (this.attackLocked(m)) return false;
    const max = this.has(m, "doubleAttack") ? 2 : 1;
    return m.attacks < max && this.attackTargets(m).length > 0;
  }

  /** Khế Ước Liyue: quái ATK cao không thể tấn công. */
  private attackLocked(m: Inst): boolean {
    const atk = this.atk(m);
    return this.faceUpField().some((s) => {
      const n = passiveN(s.card, "attackLock");
      return n > 0 && atk >= n;
    });
  }

  private attackTargets(m: Inst): PromptOption[] {
    const opts: PromptOption[] = [];
    const direct = this.has(m, "directAttack");
    for (const o of this.opponents(m.controller)) {
      const mons = o.monsters.filter((x): x is Inst => !!x);
      for (const t of mons) opts.push({ id: `t:${t.uid}`, act: "card", uid: t.uid, player: o.id });
      if ((mons.length === 0 || direct) && !this.has(m, "cannotAttackDirect")) opts.push({ id: `d:${o.id}`, act: "direct", player: o.id });
    }
    return opts;
  }

  private *battlePhase(p: Player): Gen<"main2" | "end"> {
    for (let guard = 0; guard < 100 && !p.eliminated; guard++) {
      const opts: PromptOption[] = p.monsters
        .filter((m): m is Inst => !!m && this.canAttack(m))
        .map((m) => ({ id: `atk:${m.uid}`, act: "attack" as const, uid: m.uid }));
      opts.push({ id: "toMain2", act: "toMain2" }, { id: "endTurn", act: "endTurn" });
      const [id] = yield* this.ask(p.id, "battle", opts, 1, 1, "turn");
      if (id === "toMain2") return "main2";
      if (id === "endTurn") return "end";
      const m = p.monsters.find((x) => x?.uid === id.slice(4));
      if (m) yield* this.attack(p, m);
    }
    return "end";
  }

  private *attack(p: Player, attacker: Inst): Gen {
    const [tid] = yield* this.ask(p.id, "attackTarget", this.attackTargets(attacker), 1, 1, "turn", { cardId: this.name(attacker) });
    if (!tid) return;
    const isDirect = tid.startsWith("d:");
    const target = isDirect ? null : this.findInst(tid.slice(2));
    const player = isDirect ? tid.slice(2) : target!.controller;
    attacker.attacks++;
    this.battle = { attacker, player, target, negated: false };
    this.log_(isDirect ? "attackDirect" : "attack", {
      player: p.id,
      cardId: this.name(attacker),
      target: isDirect ? player : target!.faceUp ? this.name(target!) : undefined,
      uid: attacker.uid,
      ...(target ? { tuid: target.uid } : {}),
    });
    this.pending.push({ t: "attack", attacker, player, target });
    yield* this.flush(p.id, true);

    const b = this.battle;
    this.battle = null;
    if (!b || b.negated) return;
    if (attacker.zone !== "monster" || attacker.controller !== p.id || !attacker.faceUp || attacker.position !== "atk") return;
    const defender = this.player(b.player);
    if (!defender || defender.eliminated) return;
    if (b.target && (b.target.zone !== "monster" || b.target.controller !== b.player)) {
      // Mục tiêu đã rời sân: không tính lượt tấn công này, có thể chọn lại.
      attacker.attacks--;
      this.log_("attackStopped", { player: p.id, cardId: this.name(attacker) });
      return;
    }
    yield* this.damageStep(p, attacker, defender, b.target);
  }

  /** Sát thương chiến đấu (Khiên Bảo Toàn chặn được). */
  private battleDamage(victim: Player, n: number, by: Inst): void {
    if (n <= 0) return;
    if (victim.shieldTurn === this.turn) {
      this.log_("noDamage", { player: victim.id });
      return;
    }
    this.changeLp(victim, -n);
    this.pending.push({ t: "battleDamage", inst: by, damaged: victim.id });
  }

  private survivesBattle(m: Inst): boolean {
    if (this.has(m, "battleIndestructible")) return true;
    if (this.has(m, "battleIndestructibleOnce") && m.indestructibleUsedTurn !== this.turn) {
      m.indestructibleUsedTurn = this.turn;
      return true;
    }
    return false;
  }

  private *damageStep(p: Player, attacker: Inst, defender: Player, target: Inst | null): Gen {
    const atkA = this.atk(attacker);
    if (!target) {
      this.battleDamage(defender, atkA, attacker);
      this.checkDeaths();
      yield* this.flush(p.id, false);
      return;
    }
    let flipped = false;
    if (!target.faceUp) {
      target.faceUp = true;
      flipped = true;
      this.log_("flip", { player: defender.id, cardId: this.name(target) });
    }
    const destroyed: Inst[] = [];
    if (target.position === "atk") {
      const atkT = this.atk(target);
      if (atkA > atkT) {
        this.battleDamage(defender, atkA - atkT, attacker);
        if (!this.survivesBattle(target)) destroyed.push(target);
      } else if (atkA < atkT) {
        this.battleDamage(p, atkT - atkA, target);
        if (!this.survivesBattle(attacker)) destroyed.push(attacker);
      } else if (atkA > 0) {
        if (!this.survivesBattle(target)) destroyed.push(target);
        if (!this.survivesBattle(attacker)) destroyed.push(attacker);
      }
    } else {
      const defT = this.def(target);
      if (atkA > defT) {
        if (this.has(attacker, "piercing")) {
          this.battleDamage(defender, atkA - defT, attacker);
        }
        if (!this.survivesBattle(target)) destroyed.push(target);
      } else if (atkA < defT) {
        this.battleDamage(p, defT - atkA, target);
      }
    }
    for (const d of destroyed) this.destroy(d, null, true, d === attacker ? target : attacker);
    if (flipped) this.pending.push({ t: "flip", inst: target });
    this.checkDeaths();
    yield* this.flush(p.id, false);
  }

  // ---------- Gửi trạng thái cho từng người ----------

  private cardView(i: Inst, viewer: string, reveal: boolean): CardView {
    const known = reveal || i.faceUp;
    const v: CardView = { uid: i.uid, cardId: known && !i.token ? i.card.id : null, owner: i.owner, faceUp: i.faceUp };
    if (i.zone === "monster") {
      v.position = i.position;
      if (i.faceUp) {
        v.atk = this.atk(i);
        v.def = this.def(i);
        const ab = this.abilities(i);
        if (ab.length) v.abilities = ab;
      }
    }
    if (i.token && known && isMonsterCard(i.card)) v.token = { name: i.card.name.en, attribute: i.card.attribute, level: i.card.level };
    if (i.equippedTo) v.equippedTo = i.equippedTo;
    void viewer;
    return v;
  }

  viewFor(viewer: string): DuelView {
    const players: DuelPlayerView[] = this.players.map((p) => {
      const mine = p.id === viewer;
      return {
        id: p.id,
        nickname: p.nickname,
        seat: p.seat,
        lp: p.lp,
        handCount: p.hand.length,
        deckCount: p.deck.length,
        extraCount: p.extra.length,
        ...(mine ? { hand: p.hand.map((c) => this.cardView(c, viewer, true)), extra: p.extra.map((c) => this.cardView(c, viewer, true)) } : {}),
        monsters: p.monsters.map((m) => (m ? this.cardView(m, viewer, mine) : null)),
        spellTraps: p.st.map((s) => (s ? this.cardView(s, viewer, mine) : null)),
        gy: p.gy.map((c) => this.cardView(c, viewer, true)),
        banished: p.banished.map((c) => this.cardView(c, viewer, true)),
        eliminated: p.eliminated,
        opposite: p.eliminated ? null : (this.opposite(p.id)?.id ?? null),
        connected: p.connected,
      };
    });
    const cur = this.current;
    return {
      players,
      turn: this.turn,
      turnPlayer: this.turnPlayer.id,
      phase: this.phase,
      turnDeadline: this.turnDeadline,
      prompt: cur
        ? {
            player: cur.ask.player,
            reason: cur.ask.reason,
            ...(cur.ask.player === viewer ? { options: cur.ask.options } : {}),
            min: cur.ask.min,
            max: cur.ask.max,
            deadline: cur.deadline,
          }
        : null,
      chain: this.chain.map((l) => ({ cardId: l.ctx.source.card.id, uid: l.ctx.source.uid, controller: l.ctx.controller })),
      attack: this.battle
        ? { attacker: this.battle.attacker.uid, player: this.battle.player, target: this.battle.target?.uid ?? null }
        : null,
      log: [...this.log],
      winner: this.winner,
      draw: this.isDraw,
      over: this.over,
    };
  }
}
