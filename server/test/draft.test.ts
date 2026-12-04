import { test } from "node:test";
import assert from "node:assert/strict";
import { CUBE, CARD_BY_ID, DECK_SIZE, type DraftSettings } from "@duel/shared";
import { Draft } from "../src/draft.ts";
import { DeckBuild } from "../src/deckbuild.ts";

const ids = CUBE.map((c) => c.id);
const seatsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nickname: `P${i}` }));
const settings = (s: Partial<DraftSettings> = {}): DraftSettings => ({ mode: "pass", backDraft: false, pickSeconds: 120, ...s });

/** rng cố định để kết quả lặp lại được. */
function seeded(seed = 1): () => number {
  let x = seed;
  return () => ((x = (x * 16807) % 2147483647) / 2147483647);
}

/** Cho mọi người chọn 5 lá đầu gói cho tới khi draft xong. */
function playOut(draft: Draft, seats: { id: string }[]): number {
  let picks = 0;
  for (let guard = 0; guard < 10000 && !draft.done; guard++) {
    const who = seats.find((s) => draft.canPick(s.id));
    assert.ok(who, "phải có người được chọn");
    const pack = draft.currentPack(who.id)!;
    assert.equal(draft.pick(who.id, pack.slice(0, draft.pickCount(who.id))), null);
    picks++;
  }
  return picks;
}

for (const n of [2, 3, 4]) {
  test(`Draft and Pass ${n} người: ai cũng có ≥ 40 lá, không trùng lá`, () => {
    const seats = seatsOf(n);
    const draft = new Draft(seats, settings(), ids, seeded(n));
    playOut(draft, seats);
    const all = seats.flatMap((s) => draft.pools.get(s.id)!);
    assert.equal(new Set(all).size, all.length);
    for (const s of seats) assert.ok(draft.pools.get(s.id)!.length >= 40);
    // Mỗi người nhận cùng số lá.
    assert.equal(new Set(seats.map((s) => draft.pools.get(s.id)!.length)).size, 1);
  });

  test(`Open Pack ${n} người: mỗi người đúng 40 lá`, () => {
    const seats = seatsOf(n);
    const draft = new Draft(seats, settings({ mode: "open" }), ids, seeded(n + 10));
    playOut(draft, seats);
    for (const s of seats) assert.equal(draft.pools.get(s.id)!.length, 40);
  });
}

test("4 người Draft and Pass: gói 20 lá, 2 vòng, vòng 1 chuyền trái, vòng 2 chuyền phải", () => {
  const seats = seatsOf(4);
  const draft = new Draft(seats, settings(), ids, seeded());
  assert.equal(draft.totalSteps, 2);
  assert.equal(draft.currentPack("p0")!.length, 20);
  const pack0 = draft.currentPack("p0")!;
  draft.pick("p0", pack0.slice(0, 5));
  // Phần còn lại sang ghế kế tiếp (p1), xếp sau gói của chính p1.
  assert.equal(draft.viewFor("p1").players[1].waiting, 2);
  // Chơi xong vòng 1.
  while (draft.step === 1) {
    const who = seats.find((s) => draft.canPick(s.id))!;
    draft.pick(who.id, draft.currentPack(who.id)!.slice(0, 5));
  }
  assert.equal(draft.step, 2);
  const p0 = draft.currentPack("p0")!;
  draft.pick("p0", p0.slice(0, 5));
  // Vòng 2 chuyền sang phải: p0 → p3.
  assert.equal(draft.viewFor("p0").players[3].waiting, 2);
});

test("chọn sai bị từ chối: sai số lá, lá không có trong gói, chưa tới lượt", () => {
  const seats = seatsOf(2);
  const draft = new Draft(seats, settings({ mode: "open" }), ids, seeded());
  const pack = draft.currentPack("p0")!;
  assert.equal(draft.pick("p1", pack.slice(0, 5)), "not_your_turn");
  assert.equal(draft.pick("p0", pack.slice(0, 4)), "bad_pick");
  assert.equal(draft.pick("p0", [pack[0], pack[0], pack[1], pack[2], pack[3]]), "bad_pick");
  const outside = ids.find((c) => !pack.includes(c))!;
  assert.equal(draft.pick("p0", [outside, ...pack.slice(0, 4)]), "bad_pick");
  assert.equal(draft.pick("p0", "x"), "bad_pick");
  assert.equal(draft.pick("p0", pack.slice(0, 5)), null);
});

test("Open Pack: gói sau bắt đầu từ người kế tiếp", () => {
  const seats = seatsOf(3);
  const draft = new Draft(seats, settings({ mode: "open" }), ids, seeded());
  assert.ok(draft.canPick("p0"));
  for (const id of ["p0", "p1", "p2"]) draft.pick(id, draft.currentPack(id)!.slice(0, 5));
  assert.equal(draft.step, 2);
  assert.ok(draft.canPick("p1"));
});

test("hết giờ thì máy chọn ngẫu nhiên giúp", () => {
  let clock = 1000;
  const seats = seatsOf(2);
  const draft = new Draft(seats, settings({ pickSeconds: 60 }), ids, seeded(), () => clock);
  assert.equal(draft.nextDeadline(), 1000 + 60_000);
  assert.equal(draft.tick(), false);
  clock += 60_000;
  assert.equal(draft.tick(), true);
  assert.equal(draft.pools.get("p0")!.length, 5);
  assert.equal(draft.pools.get("p1")!.length, 5);
  // Gói mới nhận được có hạn mới.
  assert.equal(draft.nextDeadline(), clock + 60_000);
});

test("xếp deck: đúng 30 lá mới sẵn sàng; Fusion tự vào Extra Deck", () => {
  const seats = seatsOf(2);
  const draft = new Draft(seats, settings(), ids, seeded(3));
  playOut(draft, seats);
  const build = new DeckBuild(seats, draft.pools, false);
  const view = build.viewFor("p0")!;
  assert.ok(view.pool.every((c) => CARD_BY_ID.get(c)!.type !== "fusion"));
  assert.ok(view.extra.every((c) => CARD_BY_ID.get(c)!.type === "fusion"));
  assert.equal(view.pool.length + view.extra.length, draft.pools.get("p0")!.length);

  assert.equal(build.setReady("p0", true), "bad_deck");
  assert.equal(build.setDeck("p0", view.pool.slice(0, DECK_SIZE + 1)), "bad_deck");
  assert.equal(build.setDeck("p0", build.viewFor("p1")!.pool.slice(0, 1)), "bad_deck");
  assert.equal(build.setDeck("p0", view.pool.slice(0, DECK_SIZE)), null);
  assert.equal(build.setReady("p0", true), null);
  assert.equal(build.allReady(() => false), false);
  // Người còn lại rời phòng hẳn thì không cần chờ.
  assert.equal(build.allReady((id) => id === "p1"), true);
  // Bỏ bớt 1 lá thì hết sẵn sàng.
  build.setDeck("p0", view.pool.slice(0, DECK_SIZE - 1));
  assert.equal(build.viewFor("p0")!.ready, false);
});

test("Back Draft: nhận toàn bộ bài của người ngồi bên phải mình", () => {
  const seats = seatsOf(3);
  const draft = new Draft(seats, settings({ backDraft: true }), ids, seeded(5));
  playOut(draft, seats);
  const build = new DeckBuild(seats, draft.pools, true);
  const v1 = build.viewFor("p1")!;
  assert.equal(v1.draftedBy, "P0");
  assert.deepEqual([...v1.pool, ...v1.extra].sort(), [...draft.pools.get("p0")!].sort());
  assert.equal(build.viewFor("p0")!.draftedBy, "P2");
});

test("xếp deck: lấy quá nhiều Fusion (không đủ 30 lá thường) thì dùng hết lá thường là được sẵn sàng", () => {
  const seats = seatsOf(2);
  const fusions = CUBE.filter((c) => c.type === "fusion").map((c) => c.id).slice(0, 13);
  const normal = CUBE.filter((c) => c.type !== "fusion").map((c) => c.id);
  const pools = new Map([
    ["p0", [...normal.slice(0, 27), ...fusions]],
    ["p1", normal.slice(27, 67)],
  ]);
  const build = new DeckBuild(seats, pools, false);
  const view = build.viewFor("p0")!;
  assert.equal(view.pool.length, 27);
  assert.equal(build.setDeck("p0", view.pool.slice(0, 26)), null);
  assert.equal(build.setReady("p0", true), "bad_deck");
  assert.equal(build.setDeck("p0", view.pool), null);
  assert.equal(build.setReady("p0", true), null);
  assert.equal(build.deckOf("p0")!.deck.length, 27);
});
