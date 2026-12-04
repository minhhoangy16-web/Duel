// Kiểm thử các cơ chế mới của 44 lá (xúc xắc, úp quái, Trap Phản đòn, cướp quái...).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CUBE, NEW_FUSIONS, NEW_MONSTERS, NEW_SPELLS, NEW_TRAPS } from "@duel/shared";
import { Duel } from "../src/duel/engine.ts";
import { mulberry32 } from "../src/duel/rng.ts";
import { botAnswer, botBuildDeck } from "../src/bot.ts";

const FILL = "sweet-madame";
const deckOf = (...first: string[]) => [...first, ...Array(30 - first.length).fill(FILL)];

function fixed(n: number, hands: string[][], extra: string[][] = []): Duel {
  const seats = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nickname: `P${i}`, deck: deckOf(...(hands[i] ?? [])), extra: extra[i] ?? [] }));
  return new Duel(seats, { seed: 1, fixed: true, now: () => 0 });
}

const idOf = (duel: Duel) => (uid: string) => {
  for (const p of duel.players) for (const c of [...p.hand, ...p.monsters, ...p.st, ...p.extra, ...p.deck, ...p.gy]) if (c?.uid === uid) return c.card.id;
  return "";
};

function pick(duel: Duel, pred: (o: { act: string; uid?: string; player?: string; cardId?: string; id: string }) => boolean): void {
  const ask = duel.current!.ask;
  const o = ask.options.find((x) => pred({ ...x, cardId: x.cardId ?? (x.uid ? idOf(duel)(x.uid) : undefined) }));
  assert.ok(o, `không có lựa chọn phù hợp ở ${ask.reason.key}: ${JSON.stringify(ask.options)}`);
  assert.equal(duel.answer(ask.player, [o.id]), null);
}
const key = (duel: Duel) => duel.current!.ask.reason.key;
const passAll = (duel: Duel) => {
  while (!duel.over && key(duel) === "respond") pick(duel, (o) => o.act === "pass");
};
const endTurn = (duel: Duel) => {
  passAll(duel);
  pick(duel, (o) => o.act === "endTurn");
  passAll(duel);
};
/** Trả lời mọi câu hỏi không phải main/battle bằng lựa chọn đầu tiên (bỏ qua phản ứng). */
const settle = (duel: Duel) => {
  for (let g = 0; g < 50 && !duel.over && key(duel) !== "main" && key(duel) !== "battle"; g++) {
    const ask = duel.current!.ask;
    if (ask.reason.key === "respond") pick(duel, (o) => o.act === "pass");
    else assert.equal(duel.answer(ask.player, ask.options.slice(0, Math.max(ask.min, 1)).map((o) => o.id)), null);
  }
};
const summon = (duel: Duel, id: string) => pick(duel, (o) => o.act === "summon" && o.cardId === id);
const activate = (duel: Duel, id: string) => pick(duel, (o) => o.act === "activate" && o.cardId === id);
const field = (duel: Duel, i: number) => duel.players[i].monsters.filter(Boolean).map((m) => m!.card.id);

test("có đủ 44 lá mới, mỗi lá có chữ tiếng Việt và tiếng Anh", () => {
  const all = [...NEW_MONSTERS, ...NEW_FUSIONS, ...NEW_SPELLS, ...NEW_TRAPS];
  assert.equal(all.length, 44);
  for (const c of all) {
    assert.ok(c.text && c.text.vi.length > 0 && c.text.vi.length === c.text.en.length, c.name.en);
    assert.ok(CUBE.includes(c));
  }
});

test("Robin: Triệu hồi Thường thì gọi quái Lv 3 từ deck tư thế thủ", () => {
  const duel = fixed(2, [["robin", FILL, FILL, FILL, FILL, "qiqi"], []]);
  summon(duel, "robin");
  settle(duel);
  assert.deepEqual(field(duel, 0).sort(), ["qiqi", "robin"]);
  assert.equal(duel.players[0].monsters.find((m) => m?.card.id === "qiqi")!.position, "def");
});

test("Đổi Vận: mọi người bỏ hết bài rồi rút lại; Qiqi bị bỏ thì tự lên sân", () => {
  const duel = fixed(2, [["reshuffle", "qiqi"], []]);
  const [a, b] = duel.players;
  activate(duel, "reshuffle");
  settle(duel);
  assert.equal(b.hand.length, 5);
  assert.equal(a.hand.length, 4, "A bỏ 4 lá còn lại trên tay rồi rút lại 4");
  assert.deepEqual(field(duel, 0), ["qiqi"]);
});

test("Kaedehara Kazuha úp quái của đối thủ", () => {
  const duel = fixed(2, [["kaedehara-kazuha"], ["amber"]]);
  endTurn(duel);
  summon(duel, "amber");
  endTurn(duel);
  summon(duel, "kaedehara-kazuha");
  settle(duel);
  const amber = duel.players[1].monsters.find(Boolean)!;
  assert.equal(amber.faceUp, false);
  assert.equal(amber.position, "def");
});

test("Phong Ấn Nguyên Tố vô hiệu Spell của đối thủ", () => {
  const duel = fixed(2, [[FILL, "memory-burn"], ["elemental-seal"]]);
  const [a, b] = duel.players;
  endTurn(duel);
  pick(duel, (o) => o.act === "setST");
  endTurn(duel);
  activate(duel, "memory-burn");
  // B được hỏi phản ứng: kích hoạt Phong Ấn.
  while (duel.current!.ask.player !== b.id) pick(duel, (o) => o.act === "pass");
  activate(duel, "elemental-seal");
  settle(duel);
  assert.equal(b.lp, 7000, "B trả 1000 LP");
  assert.ok(a.gy.some((c) => c.card.id === "memory-burn"));

});

test("Lời Thì Thầm Của Kafka: cướp quái đến hết lượt rồi trả lại", () => {
  const duel = fixed(2, [[FILL, "kafka-s-whisper"], ["amber"]]);
  endTurn(duel);
  summon(duel, "amber");
  endTurn(duel);
  activate(duel, "kafka-s-whisper");
  settle(duel);
  assert.deepEqual(field(duel, 0), ["amber"]);
  pick(duel, (o) => o.act === "toBattle");
  pick(duel, (o) => o.act === "attack");
  pick(duel, (o) => o.act === "direct");
  settle(duel);
  assert.equal(duel.players[1].lp, 8000 - 1900);
  endTurn(duel);
  assert.deepEqual(field(duel, 1), ["amber"], "Amber về lại sân của B");
  assert.deepEqual(field(duel, 0), []);
});

test("Huohuo tự Triệu hồi Đặc biệt khi LP thấp hơn đối thủ, rồi hồi 800 LP", () => {
  const duel = fixed(2, [["huohuo", "memory-burn"], ["memory-burn"]]);
  const a = duel.players[0];
  assert.ok(!duel.current!.ask.options.some((o) => o.act === "specialSummon"), "LP bằng nhau thì chưa được");
  endTurn(duel);
  activate(duel, "memory-burn");
  settle(duel);
  assert.equal(a.lp, 8000 - 300 * 5);
  endTurn(duel);
  pick(duel, (o) => o.act === "specialSummon" && o.cardId === "huohuo");
  settle(duel);
  assert.deepEqual(field(duel, 0), ["huohuo"]);
  assert.equal(a.lp, 8000 - 1500 + 800);
  // Không tốn lượt Triệu hồi Thường.
  assert.ok(duel.current!.ask.options.some((o) => o.act === "summon" || o.act === "set") || a.hand.every((c) => c.card.type !== "monster"));
});

test("Pyrois: bỏ 2 lá để Triệu hồi Đặc biệt, mọi quái +500 ATK", () => {
  const duel = fixed(2, [["pyrois", "amber", FILL, FILL], []]);
  summon(duel, "amber");
  pick(duel, (o) => o.act === "specialSummon" && o.cardId === "pyrois");
  settle(duel);
  const a = duel.players[0];
  assert.deepEqual(field(duel, 0).sort(), ["amber", "pyrois"]);
  assert.equal(a.hand.length, 1, "bỏ 2 trong 3 lá còn lại");
  assert.equal(duel.atk(a.monsters.find((m) => m?.card.id === "amber")!), 2400);
  assert.equal(a.lp, 8500);
});

test("Gương Của Mirror Maiden: chặn đòn và phản sát thương bằng ATK quái tấn công", () => {
  const duel = fixed(2, [["amber"], ["mirror-maiden-s-reflection"]]);
  summon(duel, "amber");
  endTurn(duel);
  pick(duel, (o) => o.act === "setST");
  endTurn(duel);
  pick(duel, (o) => o.act === "toBattle");
  pick(duel, (o) => o.act === "attack");
  pick(duel, (o) => o.act === "direct");
  activate(duel, "mirror-maiden-s-reflection");
  settle(duel);
  assert.equal(duel.players[0].lp, 8000 - 1900);
  assert.equal(duel.players[1].lp, 8000);
});

test("Khế Ước Liyue: quái 1500 ATK trở lên không thể tấn công", () => {
  const duel = fixed(2, [["amber", "liyue-contract"], []]);
  summon(duel, "amber");
  activate(duel, "liyue-contract");
  settle(duel);
  endTurn(duel);
  endTurn(duel);
  // Standby: trả 100 LP để giữ lá.
  settle(duel);
  pick(duel, (o) => o.act === "toBattle");
  assert.ok(!duel.current!.ask.options.some((o) => o.act === "attack"));
});

test("Vill-V thay được cho nguyên liệu có tên khi Dung Hợp", () => {
  const duel = fixed(2, [["vill-v", "seele", "fusion"], []], [["herrscher-of-the-void"], []]);
  activate(duel, "fusion");
  settle(duel);
  assert.deepEqual(field(duel, 0), ["herrscher-of-the-void"]);
});

test("Khiên Bảo Toàn: lượt này không nhận sát thương chiến đấu", () => {
  const duel = fixed(2, [["amber"], ["aegis-of-preservation"]]);
  summon(duel, "amber");
  endTurn(duel);
  pick(duel, (o) => o.act === "setST");
  endTurn(duel);
  pick(duel, (o) => o.act === "toBattle");
  pick(duel, (o) => o.act === "attack");
  pick(duel, (o) => o.act === "direct");
  activate(duel, "aegis-of-preservation");
  settle(duel);
  assert.equal(duel.players[1].lp, 8000);
});

test("Lưới Điện Cao Thế: đối thủ triệu hồi thì mất 300 LP", () => {
  const duel = fixed(2, [[FILL, "live-wire"], ["amber"]]);
  pick(duel, (o) => o.act === "setST" && o.cardId === "live-wire");
  endTurn(duel);
  endTurn(duel);
  activate(duel, "live-wire");
  settle(duel);
  endTurn(duel);
  summon(duel, "amber");
  settle(duel);
  assert.equal(duel.players[1].lp, 7700);
});

test("Rukkhadevata: mỗi lá của đối thủ vào mộ gây 300 sát thương", () => {
  const duel = fixed(2, [["nahida", "robin", "fusion"], []], [["rukkhadevata"], []]);
  activate(duel, "fusion");
  settle(duel);
  assert.deepEqual(field(duel, 0), ["rukkhadevata"]);
  // B bỏ 1 lá ngẫu nhiên: 300 sát thương.
  assert.equal(duel.players[1].lp, 7700);
});

test("Yae Miko: tung xúc xắc, gây (kết quả × 200) sát thương", () => {
  const duel = fixed(2, [["amber", "yae-miko"], []]);
  summon(duel, "amber");
  endTurn(duel);
  endTurn(duel);
  summon(duel, "yae-miko");
  settle(duel);
  activate(duel, "yae-miko");
  settle(duel);
  const lost = 8000 - duel.players[1].lp;
  assert.ok(lost >= 200 && lost <= 1200 && lost % 200 === 0, `mất ${lost}`);
  assert.ok(!duel.current!.ask.options.some((o) => o.act === "activate" && idOf(duel)(o.uid!) === "yae-miko"), "mỗi lượt 1 lần");
});

test("Neuvillette: hiến tế quái NƯỚC thì phá sạch sân người đối diện và gây sát thương theo số bài", () => {
  const duel = fixed(2, [["qiqi", "amber", "neuvillette"], ["robin", FILL]]);
  summon(duel, "qiqi");
  endTurn(duel);
  summon(duel, "robin");
  settle(duel);
  pick(duel, (o) => o.act === "setST");
  endTurn(duel);
  summon(duel, "amber");
  endTurn(duel);
  endTurn(duel);
  summon(duel, "neuvillette");
  settle(duel);
  const b = duel.players[1];
  assert.equal(b.monsters.filter(Boolean).length + b.st.filter(Boolean).length, 0);
  assert.equal(b.lp, 8000 - 200 * b.hand.length);
});

test("Tín Hiệu Nhiễu vô hiệu Trap", () => {
  const duel = fixed(2, [["amber", "signal-jammer"], ["mirror-maiden-s-reflection"]]);
  summon(duel, "amber");
  pick(duel, (o) => o.act === "setST" && o.cardId === "signal-jammer");
  endTurn(duel);
  pick(duel, (o) => o.act === "setST");
  endTurn(duel);
  pick(duel, (o) => o.act === "toBattle");
  pick(duel, (o) => o.act === "attack");
  pick(duel, (o) => o.act === "direct");
  activate(duel, "mirror-maiden-s-reflection");
  while (duel.current!.ask.player !== "p0") pick(duel, (o) => o.act === "pass");
  activate(duel, "signal-jammer");
  settle(duel);
  assert.equal(duel.players[0].lp, 7000, "trả 1000 LP, không bị phản sát thương");
  assert.equal(duel.players[1].lp, 8000 - 1900, "đòn tấn công vẫn trúng");
});

// ---------- Máy tự chơi với deck toàn lá mới ----------

for (const n of [2, 4]) {
  test(`${n} máy chơi 15 ván bằng deck nhiều lá mới, không lỗi`, () => {
    const NEW_MAIN = [...NEW_MONSTERS, ...NEW_SPELLS, ...NEW_TRAPS].map((c) => c.id);
    const OLD_MAIN = CUBE.filter((c) => c.type !== "fusion" && !NEW_MAIN.includes(c.id)).map((c) => c.id);
    const EXTRA = CUBE.filter((c) => c.type === "fusion").map((c) => c.id);
    let bad = 0;
    for (let g = 0; g < 15; g++) {
      const rng = mulberry32(900 + 10 * n + g);
      const seats = Array.from({ length: n }, (_, i) => {
        const pool = [...NEW_MAIN, ...[...OLD_MAIN].sort(() => rng() - 0.5).slice(0, 15)].sort(() => rng() - 0.5);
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
        for (const p of duel.players) {
          assert.ok(p.lp >= 0);
          const seen = new Set<string>();
          for (const c of [...p.deck, ...p.hand, ...p.extra, ...p.gy, ...p.banished, ...p.monsters, ...p.st]) {
            if (!c) continue;
            assert.ok(!seen.has(c.uid), `lá ${c.card.id} nằm ở 2 chỗ`);
            seen.add(c.uid);
          }
        }
      }
      assert.ok(duel.over, `ván ${g} chưa kết thúc sau ${steps} bước`);
    }
    assert.equal(bad, 0, "máy đưa ra câu trả lời không hợp lệ");
  });
}
