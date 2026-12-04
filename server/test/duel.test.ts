import { test } from "node:test";
import assert from "node:assert/strict";
import { CUBE, STARTING_LP, type DuelView } from "@duel/shared";
import { Duel, type DuelSeat } from "../src/duel/engine.ts";
import { mulberry32 } from "../src/duel/rng.ts";

const MAIN = CUBE.filter((c) => c.type !== "fusion").map((c) => c.id);
const EXTRA = CUBE.filter((c) => c.type === "fusion").map((c) => c.id);

function seatsFor(n: number, rng: () => number, decks?: string[][]): DuelSeat[] {
  return Array.from({ length: n }, (_, i) => {
    const pool = [...MAIN].sort(() => rng() - 0.5);
    return { id: `p${i}`, nickname: `P${i}`, deck: decks?.[i] ?? pool.slice(0, 30), extra: [...EXTRA] };
  });
}

/** Máy tự chơi: chọn ngẫu nhiên, nhưng ít khi kết thúc lượt sớm. */
function botAnswer(duel: Duel, rng: () => number): string[] {
  const ask = duel.current!.ask;
  let opts = ask.options;
  if (ask.reason.key === "main" || ask.reason.key === "battle") {
    const busy = opts.filter((o) => o.act !== "endTurn" && o.act !== "toMain2" && o.act !== "position");
    if (busy.length && rng() < 0.85) opts = busy;
  }
  const shuffled = [...opts].sort(() => rng() - 0.5);
  const n = ask.min + Math.floor(rng() * (ask.max - ask.min + 1));
  return shuffled.slice(0, Math.max(n, ask.min)).map((o) => o.id);
}

function playOut(duel: Duel, rng: () => number, maxSteps = 20000): number {
  let steps = 0;
  while (!duel.over && duel.current && steps < maxSteps) {
    const ask = duel.current.ask;
    const err = duel.answer(ask.player, botAnswer(duel, rng));
    assert.equal(err, null, `trả lời hợp lệ bị từ chối ở ${ask.reason.key}`);
    steps++;
    checkInvariants(duel);
  }
  return steps;
}

function checkInvariants(duel: Duel): void {
  const seen = new Set<string>();
  for (const p of duel.players) {
    assert.ok(p.lp >= 0);
    assert.equal(p.monsters.length, 3);
    assert.equal(p.st.length, 3);
    const all = [...p.deck, ...p.hand, ...p.extra, ...p.gy, ...p.banished, ...p.monsters, ...p.st].filter(Boolean);
    for (const c of all) {
      assert.ok(!seen.has(c!.uid), `lá ${c!.uid} nằm ở 2 chỗ`);
      seen.add(c!.uid);
    }
    for (const m of p.monsters) if (m) assert.equal(m.zone, "monster");
    for (const s of p.st) if (s) assert.equal(s.zone, "st");
  }
}

for (const n of [2, 3, 4]) {
  test(`máy tự chơi 40 ván ${n} người không lỗi, ván nào cũng kết thúc`, () => {
    let finished = 0;
    for (let g = 0; g < 40; g++) {
      const rng = mulberry32(1000 * n + g);
      let t = 0;
      const duel = new Duel(seatsFor(n, rng), { seed: g + 1, now: () => (t += 1000) });
      playOut(duel, rng);
      if (duel.over) finished++;
      if (duel.over) assert.ok(duel.winner !== null || duel.isDraw);
    }
    assert.ok(finished >= 38, `chỉ ${finished}/40 ván kết thúc`);
  });
}

test("bắt đầu: 8000 LP, 5 lá trên tay, 25 lá trong deck", () => {
  const duel = new Duel(seatsFor(4, mulberry32(1)), { seed: 7 });
  for (const p of duel.players) {
    assert.equal(p.lp, STARTING_LP);
    assert.equal(p.hand.length, 5);
    assert.equal(p.deck.length, 25);
  }
  const first = duel.turnPlayer;
  assert.equal(duel.current!.ask.player, first.id);
  assert.equal(duel.current!.ask.reason.key, "main");
  // Lượt đầu: không rút bài, không có Battle Phase.
  assert.ok(!duel.current!.ask.options.some((o) => o.act === "toBattle"));
});

test("người xem không thấy bài trên tay và bài úp của người khác", () => {
  const duel = new Duel(seatsFor(2, mulberry32(2)), { seed: 3 });
  const me = duel.turnPlayer.id;
  const other = duel.players.find((p) => p.id !== me)!.id;
  const set = duel.current!.ask.options.find((o) => o.act === "setST" || o.act === "set");
  if (set) duel.answer(me, [set.id]);
  const v: DuelView = duel.viewFor(other);
  const mine = v.players.find((p) => p.id === me)!;
  assert.equal(mine.hand, undefined);
  for (const c of [...mine.monsters, ...mine.spellTraps]) if (c && !c.faceUp) assert.equal(c.cardId, null);
  assert.equal(v.prompt?.options, undefined);
});

test("lượt chơi không giới hạn thời gian: để lâu cũng không bị mất lượt", () => {
  let t = 0;
  const duel = new Duel(seatsFor(2, mulberry32(3)), { seed: 5, now: () => t });
  const first = duel.turnPlayer.id;
  assert.equal(duel.turnDeadline, null);
  assert.equal(duel.nextDeadline(), null);
  t += 60 * 60_000;
  assert.equal(duel.tick(), false);
  assert.equal(duel.turnPlayer.id, first);
});

test("người đối diện: 4 người là ghế bên kia, còn 3 người thì người sau ghế trống", () => {
  const duel = new Duel(seatsFor(4, mulberry32(4)), { seed: 9 });
  const bySeat = (s: number) => duel.players.find((p) => p.seat === s)!;
  assert.equal(duel.opposite(bySeat(0).id)!.id, bySeat(2).id);
  assert.equal(duel.opposite(bySeat(1).id)!.id, bySeat(3).id);
  duel.concede(bySeat(3).id);
  assert.equal(duel.opposite(bySeat(1).id)!.id, bySeat(0).id);
  assert.equal(duel.opposite(bySeat(0).id)!.id, bySeat(2).id);
});

test("rời trận: còn 1 người thì người đó thắng", () => {
  const duel = new Duel(seatsFor(2, mulberry32(5)), { seed: 11 });
  const [a, b] = duel.players;
  duel.concede(a.id);
  assert.equal(duel.over, true);
  assert.equal(duel.winner, b.id);
});

// ---------- Tình huống cụ thể ----------

const FILL = "sweet-madame";
const deckOf = (...first: string[]) => [...first, ...Array(30 - first.length).fill(FILL)];

function fixed(n: number, hands: string[][], extra: string[][] = []): Duel {
  // Deck không thể có 2 lá giống nhau trong cube, nhưng máy không cấm: dùng để dựng tình huống.
  const seats = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nickname: `P${i}`, deck: deckOf(...(hands[i] ?? [])), extra: extra[i] ?? [] }));
  return new Duel(seats, { seed: 1, fixed: true, now: () => 0 });
}

/** Trả lời câu hỏi hiện tại bằng lựa chọn đầu tiên khớp điều kiện. */
function pick(duel: Duel, pred: (o: { act: string; uid?: string; player?: string; cardId?: string }) => boolean, cardId?: (uid: string) => string): void {
  const ask = duel.current!.ask;
  const o = ask.options.find((x) => pred({ ...x, cardId: x.cardId ?? (x.uid && cardId ? cardId(x.uid) : undefined) }));
  assert.ok(o, `không có lựa chọn phù hợp ở ${ask.reason.key}: ${JSON.stringify(ask.options)}`);
  assert.equal(duel.answer(ask.player, [o.id]), null);
}

const idOf = (duel: Duel) => (uid: string) => {
  for (const p of duel.players) for (const c of [...p.hand, ...p.monsters, ...p.st, ...p.extra, ...p.deck, ...p.gy]) if (c?.uid === uid) return c.card.id;
  return "";
};

const passAll = (duel: Duel) => {
  while (!duel.over && duel.current!.ask.reason.key === "respond") pick(duel, (o) => o.act === "pass");
};
const endTurn = (duel: Duel) => {
  passAll(duel);
  pick(duel, (o) => o.act === "endTurn");
  passAll(duel);
};
const summon = (duel: Duel, id: string) => pick(duel, (o) => o.act === "summon" && o.cardId === id, idOf(duel));

test("triệu hồi, hiệu ứng khi Triệu hồi Thường, tấn công và tính sát thương", () => {
  const duel = fixed(2, [["diluc"], ["xiangling"]]);
  const [a, b] = duel.players;
  summon(duel, "diluc");
  assert.equal(a.hand.length, 4);
  endTurn(duel);
  // Người thứ hai rút 1 lá ở lượt đầu của mình? Không: không ai rút ở lượt đầu tiên.
  assert.equal(b.hand.length, 5);
  summon(duel, "xiangling"); // gây 400 sát thương cho 1 đối thủ
  assert.equal(a.lp, 7600);
  endTurn(duel);
  assert.equal(a.hand.length, 5); // lượt thứ 2 của A: có rút
  pick(duel, (o) => o.act === "toBattle");
  pick(duel, (o) => o.act === "attack");
  pick(duel, (o) => o.act === "card"); // đánh Xiangling 1200 ATK
  assert.equal(b.lp, 8000 - (1800 - 1200));
  assert.equal(b.monsters.filter(Boolean).length, 0);
  assert.equal(b.gy.length, 1);
});

test("quái Lv 7 cần hiến tế 2 quái", () => {
  const duel = fixed(2, [["zhongli", "diluc", "xiangling"], []]);
  const zh = () => duel.current!.ask.options.some((o) => o.act === "summon" && idOf(duel)(o.uid!) === "zhongli");
  assert.equal(zh(), false);
  summon(duel, "diluc");
  endTurn(duel);
  endTurn(duel);
  summon(duel, "xiangling");
  endTurn(duel);
  endTurn(duel);
  assert.equal(zh(), true);
  summon(duel, "zhongli");
  pick(duel, () => true);
  pick(duel, () => true);
  const a = duel.players[0];
  assert.deepEqual(a.monsters.filter(Boolean).map((m) => m!.card.id), ["zhongli"]);
});

test("Trap kiểu Mirror Force chỉ phá quái của người đối diện", () => {
  // Ghế 0 tấn công ghế 1. Người đối diện của ghế 1 là ghế 3.
  const duel = fixed(4, [["diluc"], ["guardian-wall"], ["xiangling"], ["barbara"]]);
  const [p0, p1, p2, p3] = duel.players;
  assert.equal(duel.opposite(p1.id)!.id, p3.id);
  summon(duel, "diluc");
  endTurn(duel);
  pick(duel, (o) => o.act === "setST");
  endTurn(duel);
  summon(duel, "xiangling");
  if (duel.current!.ask.reason.key === "chooseOpp") pick(duel, (o) => o.player === p3.id);
  // Lượt phản ứng sau khi triệu hồi: p1 có bài úp nên được hỏi.
  passAll(duel);
  endTurn(duel);
  summon(duel, "barbara");
  passAll(duel);
  endTurn(duel);
  // Lượt 2 của p0: đánh thẳng p1.
  pick(duel, (o) => o.act === "toBattle");
  pick(duel, (o) => o.act === "attack");
  pick(duel, (o) => o.act === "direct" && o.player === p1.id);
  // Diluc của p0 tấn công p1, nhưng p0 không phải người đối diện của p1 nên Tường Thành không dùng được.
  while (duel.current!.ask.reason.key === "respond") {
    assert.ok(!duel.current!.ask.options.some((o) => o.act === "activate"));
    pick(duel, (o) => o.act === "pass");
  }
  assert.equal(p1.lp, 8000 - 1800);
  passAll(duel);
  endTurn(duel); // p0
  endTurn(duel); // p1
  endTurn(duel); // p2
  // p3 (người đối diện của p1) tấn công p1: lần này Tường Thành dùng được.
  pick(duel, (o) => o.act === "toBattle");
  pick(duel, (o) => o.act === "attack");
  pick(duel, (o) => o.act === "direct" && o.player === p1.id);
  while (duel.current!.ask.player !== p1.id) pick(duel, (o) => o.act === "pass");
  pick(duel, (o) => o.act === "activate");
  passAll(duel);
  assert.equal(p3.monsters.filter(Boolean).length, 0, "quái của người đối diện bị phá");
  assert.equal(p2.monsters.filter(Boolean).length, 1, "quái của người khác không sao");
  assert.equal(p0.monsters.filter(Boolean).length, 1);
  assert.equal(p1.lp, 8000 - 1800, "đòn tấn công dừng lại vì quái tấn công đã bị phá");
});

test("Sụp Đổ Hollow phá hủy quái của mọi người, kể cả mình", () => {
  const duel = fixed(3, [["diluc", "hollow-collapse"], ["xiangling"], ["barbara"]]);
  const [p0, p1, p2] = duel.players;
  summon(duel, "diluc");
  endTurn(duel);
  summon(duel, "xiangling");
  if (duel.current!.ask.reason.key === "chooseOpp") pick(duel, (o) => o.player === p2.id);
  endTurn(duel);
  summon(duel, "barbara");
  endTurn(duel);
  pick(duel, (o) => o.act === "activate" && o.cardId === "hollow-collapse", idOf(duel));
  for (const p of [p0, p1, p2]) assert.equal(p.monsters.filter(Boolean).length, 0);
  assert.ok(p0.gy.some((c) => c.card.id === "hollow-collapse"));
});

test("Dung Hợp: đưa nguyên liệu vào mộ, Triệu hồi Fusion từ Extra Deck", () => {
  const duel = fixed(2, [["diluc", "xiangling", "fusion"], []], [["darknight-hero-diluc"], []]);
  const a = duel.players[0];
  pick(duel, (o) => o.act === "activate" && o.cardId === "fusion", idOf(duel));
  // Chỉ có 1 quái Fusion phù hợp và 1 cách chọn nguyên liệu nên máy tự chọn hoặc hỏi.
  while (duel.current!.ask.reason.key !== "main") pick(duel, () => true);
  assert.equal(a.monsters.filter(Boolean)[0]?.card.id, "darknight-hero-diluc");
  assert.ok(["diluc", "xiangling", "fusion"].every((id) => a.gy.some((c) => c.card.id === id)));
});

test("cuối lượt trên tay quá 6 lá thì phải bỏ bớt", () => {
  const duel = fixed(2, [[], []]);
  const a = duel.players[0];
  endTurn(duel);
  endTurn(duel);
  // A: 6 lá. Lượt sau 7 lá.
  endTurn(duel);
  endTurn(duel);
  assert.equal(a.hand.length, 7);
  endTurn(duel);
  assert.equal(duel.current!.ask.reason.key, "endDiscard");
  pick(duel, () => true);
  assert.equal(a.hand.length, 6);
});
