import { test } from "node:test";
import assert from "node:assert/strict";
import { CUBE, FUSIONS, GENSHIN, HI3, HSR, NEW_FUSIONS, NEW_MONSTERS, NEW_SPELLS, NEW_TRAPS, SPELLS, TRAPS, ZZZ, cardText, type Card, type Effect } from "@duel/shared";

const monsters = [...GENSHIN, ...HSR, ...HI3, ...ZZZ];

test("cube có 180 lá gốc + 44 lá mới, chia đúng nhóm", () => {
  assert.equal(CUBE.length, 224);
  assert.equal(NEW_MONSTERS.length, 18);
  assert.equal(NEW_FUSIONS.length, 3);
  assert.equal(NEW_SPELLS.length, 12);
  assert.equal(NEW_TRAPS.length, 11);
  assert.equal(GENSHIN.length, 23);
  assert.equal(HSR.length, 22);
  assert.equal(HI3.length, 18);
  assert.equal(ZZZ.length, 17);
  assert.equal(FUSIONS.length, 20);
  assert.equal(SPELLS.length, 50);
  assert.equal(TRAPS.length, 30);
});

test("mỗi lá có mã riêng và tên riêng", () => {
  const ids = new Set(CUBE.map((c) => c.id));
  assert.equal(ids.size, CUBE.length);
  const names = new Set(CUBE.map((c) => c.name.en.toLowerCase()));
  assert.equal(names.size, CUBE.length);
});

test("chỉ số quái nằm trong khung sức mạnh", () => {
  for (const m of monsters) {
    const plain = m.effects.length === 0;
    if (m.level <= 4) {
      assert.ok(m.atk <= (plain ? 1900 : 1800), `${m.name.en}: Lv ${m.level} quá mạnh (${m.atk})`);
    } else if (m.level <= 6) {
      assert.ok(m.atk >= 1900 && m.atk <= 2400, `${m.name.en}: Lv ${m.level} lệch khung (${m.atk})`);
    } else {
      assert.ok(m.atk >= 2500 && m.atk <= 3000, `${m.name.en}: Lv ${m.level} lệch khung (${m.atk})`);
    }
  }
});

test("quái trùm Lv 7 trở lên có 2 hiệu ứng", () => {
  for (const m of monsters.filter((x) => x.level >= 7)) {
    assert.equal(m.effects.length, 2, `${m.name.en} cần 2 hiệu ứng`);
  }
});

test("mỗi quái Fusion là phiên bản khác của 1 nhân vật có trong Main Deck", () => {
  const names = new Set(monsters.map((m) => m.name.en));
  for (const f of FUSIONS) {
    assert.ok(names.has(f.base), `${f.name.en}: không thấy nhân vật gốc ${f.base}`);
    assert.ok(f.materials.some((m) => "name" in m && m.name === f.base), `${f.name.en}: thiếu nguyên liệu ${f.base}`);
    assert.equal(monsters.find((m) => m.name.en === f.base)?.game, f.game);
  }
});

test("chữ trên bài luôn ghi rõ Triệu hồi Thường hay Đặc biệt", () => {
  for (const c of CUBE) {
    for (const line of cardText(c, "vi")) {
      const bare = line.match(/triệu hồi(?! (Thường|Đặc biệt|Dung Hợp))/gi);
      assert.equal(bare, null, `${c.name.vi}: "${line}"`);
    }
  }
});

test("chữ trên bài sinh được ở cả 2 ngôn ngữ, không có chỗ trống", () => {
  for (const c of CUBE) {
    for (const lang of ["vi", "en"] as const) {
      const text = cardText(c, lang).join(" ");
      assert.ok(text.length > 0);
      assert.doesNotMatch(text, /undefined|NaN|\s{2,}|\[object/, `${c.name[lang]} (${lang}): ${text}`);
    }
  }
});

test("hiệu ứng xóa sạch chỉ nhắm người đối diện hoặc cả bàn (luật nhà)", () => {
  const wipes = (e: Effect) =>
    e.kind === "trigger"
      ? e.actions.flatMap((a) => ("target" in a && a.target.kind !== "this" && "count" in a.target && a.target.count === "all" ? [a.target.side] : []))
      : [];
  for (const c of CUBE as Card[]) {
    for (const e of c.effects) {
      for (const side of wipes(e)) {
        assert.ok(["opposite", "everyone", "you"].includes(side), `${c.name.en}: xóa sạch kiểu "${side}"`);
      }
    }
  }
});

test("Spell không chia theo phe, trừ lá Dung Hợp", () => {
  for (const c of SPELLS) {
    if (c.effects.some((e) => e.kind === "trigger" && e.actions.some((a) => a.do === "fusion"))) continue;
    assert.doesNotMatch(JSON.stringify(c), /"game"/, `${c.name.en} chỉ dành cho 1 game`);
  }
});

test("Fusion chỉ triệu hồi bằng lá Dung Hợp", () => {
  for (const c of FUSIONS) assert.doesNotMatch(cardText(c, "vi").join(" "), /gửi các nguyên liệu/);
});
