import { test } from "node:test";
import assert from "node:assert/strict";
import { AUCTION_BUDGET, CUBE, DECK_SIZE, QUICK_SECONDS, type DraftSettings } from "@duel/shared";
import { Draft } from "../src/draft.ts";
import { DeckBuild } from "../src/deckbuild.ts";
import { botBid, botBuildDeck, botDraftPick } from "../src/bot.ts";

const ids = CUBE.map((c) => c.id);
const seatsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nickname: `P${i}` }));
const settings = (s: Partial<DraftSettings> = {}): DraftSettings => ({ mode: "pass", backDraft: false, pickSeconds: 120, ...s });
function seeded(seed = 1): () => number {
  let x = seed;
  return () => ((x = (x * 16807) % 2147483647) / 2147483647);
}

function checkPools(draft: Draft, seats: { id: string }[], min: number) {
  const all = seats.flatMap((s) => draft.pools.get(s.id)!);
  assert.equal(new Set(all).size, all.length, "không trùng lá");
  for (const s of seats) assert.ok(draft.pools.get(s.id)!.length >= min, `ít nhất ${min} lá`);
}

for (const n of [2, 3, 4]) {
  test(`Sealed ${n} người: nhận bài ngay, đủ để xếp deck`, () => {
    const seats = seatsOf(n);
    const draft = new Draft(seats, settings({ mode: "sealed" }), ids, seeded(n));
    assert.equal(draft.done, true);
    checkPools(draft, seats, 45);
    const sizes = new Set(seats.map((s) => draft.pools.get(s.id)!.length));
    assert.equal(sizes.size, 1);
    assert.equal([...sizes][0], Math.min(60, Math.floor(ids.length / n)));
  });

  test(`Tower ${n} người: lần lượt lấy 2 trong 6 lá, mỗi người đúng 40 lá`, () => {
    const seats = seatsOf(n);
    const draft = new Draft(seats, settings({ mode: "tower" }), ids, seeded(n));
    let turn = 0;
    for (let guard = 0; guard < 1000 && !draft.done; guard++) {
      const who = seats.filter((s) => draft.canPick(s.id));
      assert.equal(who.length, 1, "mỗi lúc chỉ 1 người được lấy");
      assert.equal(who[0].id, seats[turn % n].id, "lần lượt theo ghế");
      const view = draft.viewFor(who[0].id);
      assert.ok(view.pack!.length <= 6 && view.pickCount === 2);
      assert.equal(draft.pick(who[0].id, view.pack!.slice(-2)), null);
      turn++;
    }
    assert.equal(draft.done, true);
    checkPools(draft, seats, 40);
    for (const s of seats) assert.equal(draft.pools.get(s.id)!.length, 40);
  });

  test(`Auction ${n} người: mỗi người đúng 8 lô (40 lá), điểm không âm`, () => {
    const seats = seatsOf(n);
    const rng = seeded(n + 7);
    const draft = new Draft(seats, settings({ mode: "auction" }), ids, rng);
    for (let guard = 0; guard < 1000 && !draft.done; guard++) {
      const who = seats.find((s) => draft.canBid(s.id));
      assert.ok(who);
      assert.equal(draft.bid(who.id, botBid(draft.currentLot(), draft.pointsOf(who.id), draft.lotsNeeded(who.id), rng)), null);
    }
    assert.equal(draft.done, true);
    checkPools(draft, seats, 40);
    for (const s of seats) {
      assert.equal(draft.pools.get(s.id)!.length, 40);
      assert.ok(draft.pointsOf(s.id) >= 0 && draft.pointsOf(s.id) <= AUCTION_BUDGET);
    }
  });
}

test("Auction: giá cao nhất thắng và bị trừ điểm; giá sai bị từ chối", () => {
  const seats = seatsOf(3);
  const draft = new Draft(seats, settings({ mode: "auction" }), ids, seeded(2));
  const lot = draft.currentLot();
  assert.equal(lot.length, 5);
  assert.equal(draft.bid("p0", 101), "bad_pick");
  assert.equal(draft.bid("p0", 2.5), "bad_pick");
  assert.equal(draft.bid("p0", 10), null);
  assert.equal(draft.bid("p0", 12), "not_your_turn");
  assert.equal(draft.bid("p1", 30), null);
  assert.equal(draft.bid("p2", 5), null);
  assert.deepEqual(draft.pools.get("p1"), lot);
  assert.equal(draft.pointsOf("p1"), 70);
  assert.equal(draft.pointsOf("p0"), 100);
  const last = draft.viewFor("p0").auction!.last!;
  assert.equal(last.winner, "p1");
  assert.deepEqual(last.bids, { p0: 10, p1: 30, p2: 5 });
});

test("Auction và Tower: hết giờ thì tự xử lý", () => {
  let t = 0;
  const seats = seatsOf(2);
  const a = new Draft(seats, settings({ mode: "auction" }), ids, seeded(3), () => t);
  a.bid("p0", 5);
  t += QUICK_SECONDS * 1000 + 1;
  assert.equal(a.tick(), true);
  assert.equal(a.pools.get("p0")!.length, 5, "p1 không đặt giá nên coi như 0");
  const tw = new Draft(seats, settings({ mode: "tower" }), ids, seeded(3), () => t);
  t += QUICK_SECONDS * 1000 + 1;
  assert.equal(tw.tick(), true);
  assert.equal(tw.pools.get("p0")!.length, 2);
  assert.equal(tw.canPick("p1"), true);
});

for (const mode of ["sealed", "tower", "auction"] as const) {
  test(`Máy xếp deck hợp lệ sau ${mode}`, () => {
    const seats = seatsOf(4);
    const rng = seeded(11);
    const draft = new Draft(seats, settings({ mode }), ids, rng);
    for (let guard = 0; guard < 2000 && !draft.done; guard++) {
      const s = seats.find((x) => draft.needsAction(x.id))!;
      if (draft.canBid(s.id)) draft.bid(s.id, botBid(draft.currentLot(), draft.pointsOf(s.id), draft.lotsNeeded(s.id), rng));
      else draft.pick(s.id, botDraftPick(draft.currentPack(s.id)!, draft.pickCount(s.id), rng));
    }
    const build = new DeckBuild(seats, draft.pools, false);
    for (const s of seats) {
      const deck = botBuildDeck(build.viewFor(s.id)!.pool);
      assert.equal(deck.length, DECK_SIZE);
      assert.equal(build.setDeck(s.id, deck), null);
    }
  });
}
