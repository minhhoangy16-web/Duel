// Người chơi máy: chọn bài khi draft, xếp deck và trả lời câu hỏi trong trận.
// Máy chơi theo vài luật đơn giản (không nhìn bài úp hay bài trên tay người khác),
// đủ để luyện tập khi không đủ người.
import { CARD_BY_ID, DECK_SIZE, type Card, type CardView, type DuelView, type PromptOption } from "@duel/shared";
import type { Ask } from "./duel/engine.ts";

/** Độ "mạnh" ước lượng của một lá, để chọn khi draft và xếp deck. */
export function cardScore(id: string): number {
  const c = CARD_BY_ID.get(id);
  if (!c) return 0;
  const effects = c.effects.length * 250;
  if (c.type === "monster") {
    // Quái cấp cao cần hiến tế nên kém linh hoạt hơn.
    const tribute = c.level >= 7 ? 700 : c.level >= 5 ? 350 : 0;
    return c.atk + effects - tribute;
  }
  if (c.type === "fusion") return c.atk + effects;
  return 1500 + effects + (destroys(c) ? 300 : 0);
}

const destroys = (c: Card) => JSON.stringify(c.effects).includes('"do":"destroy"');

/** Chọn n lá trong gói: lá mạnh nhất, thêm chút ngẫu nhiên cho đỡ đoán trước. */
export function botDraftPick(pack: string[], n: number, rng: () => number): string[] {
  return [...pack]
    .map((id) => ({ id, s: cardScore(id) + rng() * 400 }))
    .sort((a, b) => b.s - a.s)
    .slice(0, n)
    .map((x) => x.id);
}

/** Màn mở pack: chọn các pack có bài mạnh nhất (thêm chút ngẫu nhiên). */
export function botChoosePacks(offers: readonly { id: string; cards: string[] }[], take: number, rng: () => number): string[] {
  return offers
    .map((p) => ({ id: p.id, s: p.cards.reduce((a, c) => a + cardScore(c), 0) + rng() * 1500 }))
    .sort((a, b) => b.s - a.s)
    .slice(0, take)
    .map((p) => p.id);
}

/** Điểm trung bình của một lá trong cube, để so lô đấu giá. */
let avgScore = 0;
function averageScore(): number {
  if (!avgScore) {
    const all = [...CARD_BY_ID.keys()].map(cardScore);
    avgScore = all.reduce((a, b) => a + b, 0) / all.length;
  }
  return avgScore;
}

/**
 * Auction Draft: giá máy đặt cho một lô. Chia đều điểm cho số lô còn thiếu,
 * lô càng mạnh so với trung bình thì trả càng nhiều; thêm chút ngẫu nhiên.
 */
export function botBid(lot: string[], points: number, lotsNeeded: number, rng: () => number): number {
  if (points <= 0 || lot.length === 0) return 0;
  // Lô mạnh nhờ vài lá tốt nhất, nên tính 3 lá mạnh nhất.
  const top = lot.map(cardScore).sort((a, b) => b - a).slice(0, 3);
  const ratio = top.reduce((a, b) => a + b, 0) / (averageScore() * top.length);
  const base = points / Math.max(1, lotsNeeded);
  const want = base * Math.max(0, Math.min(3, ratio ** 4)) * (0.7 + 0.6 * rng());
  return Math.max(0, Math.min(points, Math.round(want)));
}

/** Xếp deck 30 lá từ bài đã draft: khoảng 16 quái (ít quái cấp cao), còn lại Spell/Trap. */
export function botBuildDeck(pool: string[]): string[] {
  const byScore = (ids: string[]) => [...ids].sort((a, b) => cardScore(b) - cardScore(a));
  const monsters = pool.filter((id) => CARD_BY_ID.get(id)?.type === "monster");
  const low = byScore(monsters.filter((id) => level(id) <= 4));
  const high = byScore(monsters.filter((id) => level(id) > 4)).slice(0, 4);
  const others = byScore(pool.filter((id) => CARD_BY_ID.get(id)?.type !== "monster"));
  const deck = [...byScore([...low, ...high]).slice(0, 16)];
  for (const id of others) if (deck.length < DECK_SIZE) deck.push(id);
  // Không đủ Spell/Trap thì lấy thêm quái.
  for (const id of byScore(monsters)) if (deck.length < DECK_SIZE && !deck.includes(id)) deck.push(id);
  return deck.slice(0, DECK_SIZE);
}

const level = (id: string) => {
  const c = CARD_BY_ID.get(id);
  return c && (c.type === "monster" || c.type === "fusion") ? c.level : 0;
};

/** Tra lá theo uid và người điều khiển, từ phần máy được thấy. */
function index(view: DuelView): Map<string, { card: CardView; controller: string; zone: string }> {
  const m = new Map<string, { card: CardView; controller: string; zone: string }>();
  for (const p of view.players) {
    p.monsters.forEach((c) => c && m.set(c.uid, { card: c, controller: p.id, zone: "monster" }));
    p.spellTraps.forEach((c) => c && m.set(c.uid, { card: c, controller: p.id, zone: "st" }));
    (p.hand ?? []).forEach((c) => m.set(c.uid, { card: c, controller: p.id, zone: "hand" }));
    (p.extra ?? []).forEach((c) => m.set(c.uid, { card: c, controller: p.id, zone: "extra" }));
    p.gy.forEach((c) => m.set(c.uid, { card: c, controller: p.id, zone: "gy" }));
  }
  return m;
}

const atkOf = (v?: CardView) => v?.atk ?? (v?.cardId ? (CARD_BY_ID.get(v.cardId) as { atk?: number } | undefined)?.atk ?? 0 : 0);
const defOf = (v?: CardView) => v?.def ?? (v?.cardId ? (CARD_BY_ID.get(v.cardId) as { def?: number } | undefined)?.def ?? 0 : 0);
const valueOf = (v?: CardView) => (v?.cardId ? cardScore(v.cardId) : v?.atk ?? 0);

/**
 * Trả lời một câu hỏi. `tried` đếm số lần máy đã chọn mỗi lựa chọn trong lượt này,
 * để không lặp mãi một việc vô ích (ví dụ đổi tư thế qua lại).
 */
export function botAnswer(ask: Ask, view: DuelView, me: string, rng: () => number, tried: Map<string, number>): string[] {
  const opts = ask.options;
  const cards = index(view);
  const info = (o: PromptOption) => (o.uid ? cards.get(o.uid) : undefined);
  const mine = (o: PromptOption) => info(o)?.controller === me;
  const by = (act: string) => opts.filter((o) => o.act === act);
  const fresh = (o: PromptOption) => (tried.get(o.id) ?? 0) < 1;
  const pickN = (sorted: PromptOption[]) => {
    const n = Math.min(Math.max(ask.min, 1), ask.max, sorted.length);
    return sorted.slice(0, n).map((o) => o.id);
  };
  const desc = (f: (o: PromptOption) => number) => [...opts].sort((a, b) => f(b) - f(a));
  const asc = (f: (o: PromptOption) => number) => [...opts].sort((a, b) => f(a) - f(b));
  const me_ = view.players.find((p) => p.id === me);

  switch (ask.reason.key) {
    case "main": {
      // Thứ tự ưu tiên: kích hoạt hiệu ứng, triệu hồi quái mạnh nhất, úp Trap, lật quái, rồi đánh hoặc hết lượt.
      // Tự Triệu hồi Đặc biệt từ tay (không tốn lượt Triệu hồi Thường).
      const hss = by("specialSummon").filter(fresh);
      if (hss.length) return [desc((o) => atkOf(info(o)?.card)).find((o) => hss.includes(o))!.id];
      const activate = by("activate").filter(fresh);
      if (activate.length && rng() < 0.85) return [activate[Math.floor(rng() * activate.length)].id];
      const summons = [...by("summon"), ...by("set")].filter(fresh);
      if (summons.length) {
        const best = summons.sort((a, b) => atkOf(info(b)?.card) - atkOf(info(a)?.card))[0];
        // Quái yếu thì úp thủ, quái khá thì triệu hồi tấn công.
        const weak = atkOf(info(best)?.card) < 1200;
        const pickSet = weak ? by("set").find((o) => o.uid === best.uid) : by("summon").find((o) => o.uid === best.uid);
        return [(pickSet ?? best).id];
      }
      const setST = by("setST").filter(fresh);
      if (setST.length) {
        const trap = setST.find((o) => CARD_BY_ID.get(info(o)?.card.cardId ?? "")?.type === "trap");
        if (trap) return [trap.id];
        if (rng() < 0.3) return [setST[0].id];
      }
      const flip = by("flipSummon").filter(fresh);
      if (flip.length) return [flip[0].id];
      // Quái đang thủ mà mạnh thì chuyển sang tấn công.
      const pos = by("position").filter((o) => fresh(o) && info(o)?.card.position === "def" && atkOf(info(o)?.card) >= 1500);
      if (pos.length) return [pos[0].id];
      const toBattle = by("toBattle")[0];
      const myMonsters = me_?.monsters.filter((c) => c && c.faceUp && c.position === "atk").length ?? 0;
      if (toBattle && myMonsters > 0) return [toBattle.id];
      return [(by("endTurn")[0] ?? by("toMain2")[0] ?? opts[0]).id];
    }
    case "battle": {
      const attacks = by("attack").filter(fresh);
      if (attacks.length) return [desc((o) => atkOf(info(o)?.card)).find((o) => attacks.includes(o))!.id];
      return [(by("toMain2")[0] ?? by("endTurn")[0] ?? opts[0]).id];
    }
    case "attackTarget": {
      const direct = by("direct");
      if (direct.length) {
        // Đánh thẳng người ít LP nhất.
        const lp = (id?: string) => view.players.find((p) => p.id === id)?.lp ?? 99999;
        return [direct.sort((a, b) => lp(a.player) - lp(b.player))[0].id];
      }
      const attacker = view.attack?.attacker ? cards.get(view.attack.attacker)?.card : undefined;
      const power = atkOf(attacker);
      const targets = by("card");
      const strength = (o: PromptOption) => {
        const c = info(o)?.card;
        if (!c?.faceUp) return 1500; // lá úp: đoán chừng
        return c.position === "def" ? defOf(c) : atkOf(c);
      };
      const beatable = targets.filter((o) => strength(o) < power);
      const pool = beatable.length ? beatable : targets;
      // Đánh được thì hạ quái mạnh nhất có thể; không thì đánh quái yếu nhất.
      const chosen = beatable.length ? pool.sort((a, b) => strength(b) - strength(a))[0] : pool.sort((a, b) => strength(a) - strength(b))[0];
      return [(chosen ?? opts[0]).id];
    }
    case "respond": {
      // Không dùng Trap Phản đòn để chặn lá của chính mình.
      const top = view.chain[view.chain.length - 1];
      const ownTop = top?.controller === me;
      const acts = opts.filter((o) => {
        if (o.act !== "activate" && o.act !== "card") return false;
        const c = CARD_BY_ID.get(info(o)?.card.cardId ?? "");
        return !(ownTop && c?.type === "trap" && c.subtype === "counter");
      });
      if (acts.length && rng() < 0.75) return [acts[0].id];
      return [(by("pass")[0] ?? opts[0]).id];
    }
    case "tribute":
    case "discard":
    case "endDiscard":
    case "fusionMaterial":
      // Bỏ đi những lá ít giá trị nhất.
      return pickN(asc((o) => valueOf(info(o)?.card ?? ({ cardId: o.cardId } as CardView))));
    case "search":
    case "recover":
    case "lookTop":
    case "handDiscard":
    case "summonCard":
    case "fusionMonster":
      return pickN(desc((o) => (o.cardId ? cardScore(o.cardId) : valueOf(info(o)?.card))));
    case "equipTarget":
      // Trang bị cho quái mạnh nhất của mình.
      return pickN(desc((o) => (mine(o) ? 10000 : 0) + atkOf(info(o)?.card)));
    case "target": {
      // Thường là hiệu ứng có hại: nhắm lá của đối thủ, lá mạnh nhất trước.
      return pickN(desc((o) => (mine(o) ? -10000 : 0) + valueOf(info(o)?.card)));
    }
    case "chooseOpp": {
      const lp = (o: PromptOption) => view.players.find((p) => p.id === o.player)?.lp ?? 0;
      return pickN(asc(lp));
    }
    case "position": {
      const card = ask.reason.cardId ? CARD_BY_ID.get(ask.reason.cardId) : undefined;
      const atk = card && "atk" in card ? card.atk : 0;
      const def = card && "def" in card ? card.def : 0;
      const want = atk >= def ? "atk" : "def";
      return [(by(want)[0] ?? opts[0]).id];
    }
    case "optional":
      return [(by("yes")[0] ?? opts[0]).id];
    case "upkeep":
      // Còn nhiều LP thì trả để giữ lá.
      return [((me_?.lp ?? 0) > 2500 ? by("yes")[0] : by("no")[0])?.id ?? opts[0].id];
    default: {
      const shuffled = [...opts].sort(() => rng() - 0.5);
      return pickN(shuffled);
    }
  }
}
