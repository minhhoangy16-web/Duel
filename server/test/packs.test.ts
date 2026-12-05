import { test } from "node:test";
import assert from "node:assert/strict";
import { CUBE, DRAFT_MODES, isHotCard, packPlan, packTier, type DraftSettings } from "@duel/shared";
import { Draft } from "../src/draft.ts";
import { botBid, botChoosePacks, botDraftPick } from "../src/bot.ts";

const ids = CUBE.map((c) => c.id);
const seatsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nickname: `P${i}` }));
const settings = (s: Partial<DraftSettings> = {}): DraftSettings => ({ mode: "pass", backDraft: false, pickSeconds: 120, ...s });
function seeded(seed = 1): () => number {
  let x = seed;
  return () => ((x = (x * 16807) % 2147483647) / 2147483647);
}

for (const mode of DRAFT_MODES) {
  for (const n of [2, 3, 4]) {
    test(`Mở pack ${mode} ${n} người: chọn X trong Y pack, bài draft chỉ đến từ pack đã xé`, () => {
      const seats = seatsOf(n);
      const rng = seeded(n * 7 + mode.length);
      const draft = new Draft(seats, settings({ mode }), ids, rng, Date.now, { packs: true });
      const plan = packPlan(mode, n, ids.length);
      assert.equal(draft.stage, "packs");
      assert.ok(plan.offer > plan.take);
      const v = draft.viewFor("p0");
      assert.equal(v.packs!.offers.length, plan.offer);
      assert.equal(v.packs!.take, plan.take);
      // Pack úp không lộ bài.
      assert.equal("cards" in v.packs!.offers[0], false);
      assert.equal(draft.choosePacks("p0", v.packs!.offers.slice(0, plan.take - 1).map((o) => o.id)), "bad_pick");
      const opened = new Set<string>();
      for (const s of seats) {
        const pick = botChoosePacks(draft.packOffers(s.id), draft.packTake, rng);
        assert.equal(draft.choosePacks(s.id, pick), null);
        const mine = draft.viewFor(s.id).packs!.opened!;
        assert.equal(mine.length, plan.take);
        for (const p of mine) {
          assert.equal(p.cards.length, 5);
          assert.equal(p.tier, packTier(p.cards));
          p.cards.forEach((c) => opened.add(c));
        }
      }
      assert.equal(draft.stage, "packs", "còn chờ mọi người xem xong");
      for (const s of seats) assert.equal(draft.packsOpened(s.id), null);
      for (let guard = 0; guard < 5000 && !draft.done; guard++) {
        const s = seats.find((x) => draft.needsAction(x.id))!;
        if (draft.canBid(s.id)) draft.bid(s.id, botBid(draft.currentLot(), draft.pointsOf(s.id), draft.lotsNeeded(s.id), rng));
        else draft.pick(s.id, botDraftPick(draft.currentPack(s.id)!, draft.pickCount(s.id), rng));
      }
      assert.equal(draft.done, true);
      const all = seats.flatMap((s) => draft.pools.get(s.id)!);
      assert.equal(new Set(all).size, all.length, "không trùng lá");
      assert.ok(all.every((c) => opened.has(c)), "mọi lá đều từ pack đã xé");
      for (const s of seats) assert.ok(draft.pools.get(s.id)!.length >= 40);
    });
  }
}

test("Hết giờ chọn pack: máy chọn giúp; hết giờ xem: vào draft", () => {
  let t = 1000;
  const seats = seatsOf(3);
  const draft = new Draft(seats, settings({ mode: "open" }), ids, seeded(5), () => t, { packs: true });
  t = draft.nextDeadline()! + 1;
  assert.equal(draft.tick(), true);
  assert.equal(draft.stage, "packs");
  assert.ok(seats.every((s) => draft.viewFor(s.id).packs!.chosen));
  t = draft.nextDeadline()! + 1;
  draft.tick();
  assert.equal(draft.stage, "draft");
  assert.equal(draft.canPick("p0"), true);
});

test("Pack có quái cấp 8+ thì vàng, 2 lá xịn thì rainbow", () => {
  const hot = ids.filter(isHotCard);
  const cold = ids.filter((c) => !isHotCard(c));
  assert.ok(hot.includes("raiden-shogun") && hot.includes("hollow-collapse"));
  assert.equal(packTier(cold.slice(0, 5)), "normal");
  assert.equal(packTier(["raiden-shogun", ...cold.slice(0, 4)]), "gold");
  assert.equal(packTier(["raiden-shogun", "hollow-collapse", ...cold.slice(0, 3)]), "rainbow");
});
