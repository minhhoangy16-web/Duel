import { test } from "node:test";
import assert from "node:assert/strict";
import { CARD_BY_ID, CUBE, DECK_SIZE, DEFAULT_DRAFT_SETTINGS } from "@duel/shared";
import { Lobby } from "../src/lobby.ts";
import { Draft } from "../src/draft.ts";
import { DeckBuild } from "../src/deckbuild.ts";
import { Duel } from "../src/duel/engine.ts";
import { mulberry32 } from "../src/duel/rng.ts";
import { botAnswer, botBuildDeck, botDraftPick } from "../src/bot.ts";

test("chủ phòng thêm và bỏ máy; máy không làm chủ phòng", () => {
  const lobby = new Lobby("r");
  lobby.addPlayer("h", "Minh");
  assert.equal(lobby.addBot("someone"), "not_host");
  assert.equal(lobby.addBot("h"), null);
  assert.equal(lobby.addBot("h"), null);
  assert.equal(lobby.addBot("h"), null);
  assert.equal(lobby.addBot("h"), "room_full");
  const bots = lobby.viewFor("h").players.filter((p) => p.isBot);
  assert.equal(bots.length, 3);
  assert.equal(new Set(bots.map((b) => b.nickname)).size, 3);
  assert.ok(lobby.canStart());
  assert.equal(lobby.removeBot("h", bots[0].id), null);
  assert.equal(lobby.size, 3);
  // Người thật rời: không có người thật nào để làm chủ phòng.
  lobby.removePlayer("h");
  assert.equal(lobby.hostId, null);
});

test("máy draft và xếp deck hợp lệ", () => {
  const rng = mulberry32(7);
  const seats = [0, 1, 2, 3].map((i) => ({ id: `b${i}`, nickname: `B${i}` }));
  const draft = new Draft(seats, { ...DEFAULT_DRAFT_SETTINGS }, CUBE.map((c) => c.id), mulberry32(3));
  for (let guard = 0; guard < 1000 && !draft.done; guard++) {
    const s = seats.find((x) => draft.canPick(x.id))!;
    assert.equal(draft.pick(s.id, botDraftPick(draft.currentPack(s.id)!, draft.pickCount(s.id), rng)), null);
  }
  assert.ok(draft.done);
  const build = new DeckBuild(seats, draft.pools, false);
  for (const s of seats) {
    const deck = botBuildDeck(build.viewFor(s.id)!.pool);
    assert.equal(deck.length, DECK_SIZE);
    assert.equal(build.setDeck(s.id, deck), null);
    assert.equal(build.setReady(s.id, true), null);
    const monsters = deck.filter((id) => CARD_BY_ID.get(id)?.type === "monster").length;
    assert.ok(monsters >= 10, `deck có ${monsters} quái`);
  }
  assert.ok(build.allReady(() => false));
});

for (const n of [2, 4]) {
  test(`${n} máy tự chơi 20 ván đến hết, mọi câu trả lời đều hợp lệ`, () => {
    const MAIN = CUBE.filter((c) => c.type !== "fusion").map((c) => c.id);
    const EXTRA = CUBE.filter((c) => c.type === "fusion").map((c) => c.id);
    let bad = 0;
    for (let g = 0; g < 20; g++) {
      const rng = mulberry32(500 + 10 * n + g);
      const seats = Array.from({ length: n }, (_, i) => {
        const pool = [...MAIN].sort(() => rng() - 0.5).slice(0, 45);
        return { id: `p${i}`, nickname: `P${i}`, deck: botBuildDeck(pool), extra: [...EXTRA] };
      });
      let t = 0;
      const duel = new Duel(seats, { seed: g + 1, now: () => (t += 1000) });
      const tried = new Map<string, { turn: number; m: Map<string, number> }>();
      let steps = 0;
      while (!duel.over && duel.current && steps < 20000) {
        const ask = duel.current.ask;
        const view = duel.viewFor(ask.player);
        let memo = tried.get(ask.player);
        if (!memo || memo.turn !== view.turn) tried.set(ask.player, (memo = { turn: view.turn, m: new Map() }));
        const ans = botAnswer(ask, view, ask.player, rng, memo.m);
        for (const id of ans) memo.m.set(id, (memo.m.get(id) ?? 0) + 1);
        if (duel.answer(ask.player, ans)) {
          bad++;
          duel.answer(ask.player, duel.autoAnswer(ask));
        }
        steps++;
      }
      assert.ok(duel.over, `ván ${g} chưa kết thúc sau ${steps} bước`);
    }
    assert.equal(bad, 0, "máy đưa ra câu trả lời không hợp lệ");
  });
}
