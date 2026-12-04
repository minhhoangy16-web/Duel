// 44 lá mới (file 40-la-moi-de-xuat-v2.xlsx, 2026-12-04).
// Chữ trên bài lấy đúng từ file (cột tiếng Anh và tiếng Việt), nên mỗi lá có `text` viết tay.
// Các khối hiệu ứng bên dưới là luật chạy trong game.
import {
  ATTACKS, DESTROYED, DIES_IN_BATTLE, FLIP, HITS, MAIN, NS, OPP_ATTACK, SS, STANDBY, SAME, ATTACKER, THIS,
  act, all, aura, banish, bounce, damage, destroy, draw, fusion, grant, has, heal, mon, on, onCost, onOpt, onOptCost,
  recoverMon, searchMon, spell, st, summonFrom, trap, monster, buff, discard,
} from "./build.ts";
import type { Action, Card, Effect, Trigger } from "./types.ts";

const T = (vi: string[], en: string[]) => ({ vi, en });
const roll: Action = { do: "roll" };
const coin: Action = { do: "roll", coin: true };
const onRoll = (values: number[], ...actions: Action[]): Action => ({ do: "onRoll", values, actions });
const HEADS = [1];
const TAILS = [2];
const fusionSpell: Action = { do: "search", what: { type: "fusionSpell" } };
const handSummon = (cond: Omit<Extract<Trigger, { when: "handSummon" }>, "when"> = {}, cost?: { discard: number }): Effect => ({
  kind: "trigger",
  trigger: { when: "handSummon", ...cond },
  actions: [],
  ...(cost ? { cost } : {}),
});
const counter = (type: "spell" | "trap", opts: { byOpp?: boolean; battleOnly?: boolean } = {}): Trigger => ({ when: "cardActivated", type, ...opts });
const NEGATE: Action = { do: "negateActivation" };
const withText = <C extends Card>(c: C, text: { vi: string[]; en: string[] }): C => ({ ...c, text });

export const NEW_MONSTERS: Card[] = [
  // ---------- Genshin ----------
  withText(
    monster("Yae Miko", "genshin", "light", 6, 2300, 1600, onOpt(MAIN, roll, { do: "damage", n: 200, player: "oneOpp", per: "roll" })),
    T(
      ["Mỗi lượt 1 lần, trong Main Phase của bạn: tung 1 xúc xắc, rồi gây sát thương bằng (kết quả × 200) cho 1 đối thủ."],
      ["Once per turn, during your Main Phase: roll a die, then inflict (result × 200) damage to 1 opponent."],
    ),
  ),
  withText(
    monster("Neuvillette", "genshin", "water", 8, 3000, 2500,
      on({ when: "normalSummon", tributeAttr: "water" }, destroy({ kind: "card", side: "opposite", count: "all" }), { do: "damage", n: 200, player: "allOpp", per: "hand" }),
      onOptCost(MAIN, { payLp: 1000 }, destroy(mon("oneOpp"))),
      on(ATTACKS, heal(500)),
    ),
    T(
      [
        "Khi lá này được Triệu hồi Thường bằng cách hiến tế ít nhất 1 quái NƯỚC: phá hủy mọi lá bài của người đối diện, đồng thời gây sát thương cho mỗi đối thủ bằng (200 × số lá trên tay người đó).",
        "Mỗi lượt 1 lần, trong Main Phase của bạn: trả 1000 LP để phá hủy 1 quái của 1 đối thủ.",
        "Khi lá này tuyên bố tấn công: hồi 500 LP.",
      ],
      [
        "When this card is Tribute Summoned using at least 1 WATER monster: destroy all cards the opposite player controls, also inflict damage to each opponent equal to 200 × the number of cards in their hand.",
        "Once per turn, during your Main Phase: pay 1000 LP; destroy 1 monster an opponent controls.",
        "When this card declares an attack: gain 500 LP.",
      ],
    ),
  ),
  withText(
    monster("Kaedehara Kazuha", "genshin", "wind", 4, 1600, 1200, on(NS, { do: "position", target: mon("oneOpp", { faceUp: true }), to: "down" })),
    T(
      ["Khi lá này được Triệu hồi Thường: đổi 1 quái ngửa của 1 đối thủ sang tư thế phòng thủ úp."],
      ["When this card is Normal Summoned: change 1 face-up monster an opponent controls to face-down Defense Position."],
    ),
  ),
  withText(
    monster("Lyney", "genshin", "fire", 4, 1700, 1000, onOpt(MAIN, coin, onRoll(HEADS, draw(2)), onRoll(TAILS, discard(1)))),
    T(
      ["Mỗi lượt 1 lần, trong Main Phase của bạn: tung 1 đồng xu. Ngửa: rút 2 lá. Sấp: bỏ 1 lá trên tay (tự chọn)."],
      ["Once per turn, during your Main Phase: toss a coin. Heads: draw 2 cards. Tails: discard 1 card."],
    ),
  ),
  withText(
    monster("Qiqi", "genshin", "water", 3, 800, 1500, on({ when: "discarded" }, summonFrom("this", undefined, "def")), on(STANDBY, heal(300))),
    T(
      [
        "Khi lá này bị bỏ từ tay vào mộ (do hiệu ứng hoặc chi phí): Triệu hồi Đặc biệt lá này tư thế phòng thủ.",
        "Mỗi Standby Phase của bạn: hồi 300 LP.",
      ],
      [
        "If this card is discarded from your hand to the GY (by an effect or cost): Special Summon this card in Defense Position.",
        "During each of your Standby Phases: gain 300 LP.",
      ],
    ),
  ),
  // ---------- Star Rail ----------
  withText(
    monster("Fu Xuan", "hsr", "dark", 7, 2400, 3000, onOpt(MAIN, { do: "lookTop", n: 3 }), onOpt({ when: "allyAttacked" }, { do: "negateAttack" })),
    T(
      [
        "Mỗi lượt 1 lần, trong Main Phase của bạn: xem 3 lá trên cùng deck của bạn, lấy 1 lá lên tay, gửi số còn lại vào mộ.",
        "Mỗi lượt 1 lần, khi quái khác của bạn bị tấn công: vô hiệu đòn tấn công đó.",
      ],
      [
        "Once per turn, during your Main Phase: look at the top 3 cards of your Deck, add 1 to your hand, and send the rest to the GY.",
        "Once per turn, when another monster you control is attacked: negate that attack.",
      ],
    ),
  ),
  withText(
    monster("Robin", "hsr", "earth", 4, 1200, 1400, on(NS, summonFrom("deck", { maxLevel: 3 }, "def"))),
    T(
      ["Khi lá này được Triệu hồi Thường: Triệu hồi Đặc biệt 1 quái Lv 3 trở xuống từ deck của bạn tư thế phòng thủ."],
      ["When this card is Normal Summoned: Special Summon 1 Level 3 or lower monster from your Deck in Defense Position."],
    ),
  ),
  withText(
    monster("Dr. Ratio", "hsr", "light", 5, 2100, 1300, on(HITS, { do: "discardChosen", player: "damaged" })),
    T(
      ["Khi lá này gây sát thương chiến đấu cho 1 đối thủ: xem tay của đối thủ đó, chọn 1 lá để họ bỏ vào mộ."],
      ["When this card inflicts battle damage to an opponent: look at their hand and discard 1 card from it of your choice."],
    ),
  ),
  withText(
    monster("Huohuo", "hsr", "wind", 3, 700, 1300, handSummon({ lowerLp: true }), on(SS, heal(800))),
    T(
      ["Nếu LP của bạn thấp hơn 1 đối thủ: bạn có thể Triệu hồi Đặc biệt lá này từ tay.", "Khi lá này được Triệu hồi Đặc biệt: hồi 800 LP."],
      ["If your LP is lower than an opponent's: you can Special Summon this card from your hand.", "When this card is Special Summoned: gain 800 LP."],
    ),
  ),
  withText(
    monster("Boothill", "hsr", "earth", 6, 2400, 1200, on(ATTACKS, roll, onRoll([5, 6], buff(THIS, 1000), grant(THIS, "piercing")))),
    T(
      ["Khi lá này tuyên bố tấn công: tung 1 xúc xắc. Ra 5 hoặc 6: lá này +1000 ATK và gây sát thương xuyên thủ đến hết lượt."],
      ["When this card declares an attack: roll a die. On a 5 or 6: this card gains 1000 ATK and inflicts piercing damage until the end of the turn."],
    ),
  ),
  // ---------- Honkai 3rd ----------
  withText(
    monster("Otto Apocalypse", "hi3", "dark", 7, 2600, 2200, on(NS, summonFrom("anyGy")), onOptCost(MAIN, { discard: 1 }, recoverMon())),
    T(
      [
        "Khi lá này được Triệu hồi Thường: Triệu hồi Đặc biệt 1 quái từ mộ của bất kỳ người chơi nào lên sân của bạn.",
        "Mỗi lượt 1 lần, trong Main Phase của bạn: bỏ 1 lá trên tay để lấy 1 quái từ mộ của bạn về tay.",
      ],
      [
        "When this card is Normal Summoned: Special Summon 1 monster from any player's GY to your field.",
        "Once per turn, during your Main Phase: discard 1 card; add 1 monster from your GY to your hand.",
      ],
    ),
  ),
  withText(
    monster("Vill-V", "hi3", "dark", 4, 1200, 1200, has("fusionSubstitute"), on(NS, fusionSpell)),
    T(
      [
        "Khi Triệu hồi Dung Hợp, lá này có thể thay cho 1 nguyên liệu có tên (vd: thay \"Kiana\").",
        "Khi lá này được Triệu hồi Thường: tìm 1 lá Spell Dung Hợp (Dung Hợp, Gnosis, Stellaron, Lõi Herrscher, Bùng Nổ Ether) từ deck lên tay.",
      ],
      [
        "This card can substitute for 1 named Fusion Material (e.g. \"Kiana\").",
        "When this card is Normal Summoned: add 1 Fusion Spell (Polymerization, Gnosis, Stellaron, Herrscher Core, Ether Surge) from your Deck to your hand.",
      ],
    ),
  ),
  withText(
    monster("Kallen Kaslana", "hi3", "fire", 4, 1700, 800, on(NS, { do: "mill", n: 2, atkPerMonster: 400 })),
    T(
      ["Khi lá này được Triệu hồi Thường: gửi 2 lá trên cùng deck của bạn vào mộ, rồi lá này +400 ATK cho mỗi quái được gửi đi."],
      ["When this card is Normal Summoned: send the top 2 cards of your Deck to the GY, then this card gains 400 ATK for each monster sent."],
    ),
  ),
  withText(
    monster("Su", "hi3", "earth", 3, 900, 1700, on(FLIP, bounce({ kind: "monster", side: "anyone", count: 2, upTo: true }))),
    T(["FLIP: chọn tối đa 2 quái trên sân, đưa chúng về tay chủ của chúng."], ["FLIP: Target up to 2 monsters on the field; return them to the hand."]),
  ),
  // ---------- ZZZ ----------
  withText(
    monster("Pyrois", "zzz", "dark", 7, 2500, 2500, handSummon({}, { discard: 2 }), on(SS, buff(all("you"), 500), heal(500))),
    T(
      [
        "Bạn có thể Triệu hồi Đặc biệt lá này từ tay bằng cách bỏ 2 lá trên tay.",
        "Khi lá này được Triệu hồi Đặc biệt: mọi quái của bạn +500 ATK đến hết lượt, rồi hồi 500 LP.",
      ],
      [
        "You can Special Summon this card from your hand by discarding 2 cards.",
        "When this card is Special Summoned: all monsters you control gain 500 ATK until the end of the turn, then gain 500 LP.",
      ],
    ),
  ),
  withText(
    monster("Evelyn", "zzz", "fire", 6, 2400, 1300, on(NS, { do: "control", target: mon("oneOpp", { maxLevel: 4 }) })),
    T(
      ["Khi lá này được Triệu hồi Thường: lấy quyền điều khiển 1 quái Lv 4 trở xuống của 1 đối thủ đến hết lượt."],
      ["When this card is Normal Summoned: take control of 1 Level 4 or lower monster an opponent controls until the end of the turn."],
    ),
  ),
  withText(
    monster("Tsukishiro Yanagi", "zzz", "light", 5, 2100, 1500, handSummon({ control: { game: "zzz" } }), on(SS, destroy(st("oneOpp")))),
    T(
      ["Nếu bạn điều khiển quái ZZZ: bạn có thể Triệu hồi Đặc biệt lá này từ tay.", "Khi lá này được Triệu hồi Đặc biệt: phá hủy 1 lá Spell/Trap của 1 đối thủ."],
      ["If you control a ZZZ monster: you can Special Summon this card from your hand.", "When this card is Special Summoned: destroy 1 Spell/Trap an opponent controls."],
    ),
  ),
  withText(
    monster("Lighter", "zzz", "fire", 4, 1800, 1000, on(DIES_IN_BATTLE, roll, { do: "damage", n: 300, player: "attackerController", per: "roll" })),
    T(
      ["Khi lá này bị phá hủy trong chiến đấu: tung 1 xúc xắc, gây sát thương bằng (kết quả × 300) cho người tấn công."],
      ["When this card is destroyed by battle: roll a die and inflict (result × 300) damage to the attacking player."],
    ),
  ),
];

export const NEW_FUSIONS: Card[] = [
  withText(
    fusion("Rukkhadevata", "genshin", "earth", 8, 2800, 2800, "Nahida", [{ name: "Nahida" }, { filter: { attribute: "earth" } }],
      on({ when: "fusionSummon" }, { do: "discardRandom", player: "allOpp" }),
      { kind: "passive", rule: "burnOppToGy", n: 300 },
    ),
    T(
      ["Khi lá này được Triệu hồi Dung Hợp: mọi đối thủ bỏ 1 lá ngẫu nhiên trên tay.", "Mỗi khi 1 lá bài của đối thủ bị gửi vào mộ: gây 300 sát thương cho người đó (mỗi lá)."],
      ["When this card is Fusion Summoned: each opponent discards 1 random card.", "Each time an opponent's card is sent to the GY: inflict 300 damage to that player (per card)."],
    ),
  ),
  withText(
    fusion("Dan Heng • Permansor Terrae", "hsr", "light", 7, 2400, 2800, "Dan Heng", [{ name: "Dan Heng" }, { filter: { attribute: "light" } }],
      on(SS, summonFrom("gy", { maxLevel: 4 }, "def")),
      aura(all("you", { other: true }), 0, 500, "stImmune"),
    ),
    T(
      [
        "Khi lá này được Triệu hồi Đặc biệt: Triệu hồi Đặc biệt 1 quái Lv 4 trở xuống từ mộ của bạn tư thế phòng thủ.",
        "Khi lá này ngửa trên sân: mọi quái khác của bạn +500 DEF và không bị phá hủy bởi Spell/Trap.",
      ],
      [
        "When this card is Special Summoned: Special Summon 1 Level 4 or lower monster from your GY in Defense Position.",
        "Other monsters you control gain 500 DEF and cannot be destroyed by Spells/Traps.",
      ],
    ),
  ),
  withText(
    fusion("Herrscher of the Void", "hi3", "dark", 9, 3200, 2400, "Kiana", [{ name: "Kiana" }, { filter: { attribute: "dark" } }],
      on({ when: "fusionSummon" }, banish({ kind: "card", side: "oneOpp", count: 1 })),
      on(DESTROYED, summonFrom("gyOrDeck", { name: "Kiana" })),
    ),
    T(
      ["Khi lá này được Triệu hồi Dung Hợp: trục xuất 1 lá bài của 1 đối thủ.", "Khi lá này bị phá hủy: Triệu hồi Đặc biệt 1 \"Kiana\" từ mộ hoặc deck của bạn."],
      ["When this card is Fusion Summoned: banish 1 card an opponent controls.", "When this card is destroyed: Special Summon 1 \"Kiana\" from your GY or Deck."],
    ),
  ),
];

export const NEW_SPELLS: Card[] = [
  withText(
    spell({ vi: "Cẩm Nang Dung Hợp", en: "Fusion Manual" }, "normal", act(fusionSpell)),
    T(
      ["Tìm 1 lá Spell Dung Hợp (Dung Hợp, Gnosis, Stellaron, Lõi Herrscher, Bùng Nổ Ether) từ deck lên tay."],
      ["Add 1 Fusion Spell (Polymerization, Gnosis, Stellaron, Herrscher Core, Ether Surge) from your Deck to your hand."],
    ),
  ),
  withText(
    spell({ vi: "Hồi Âm Bản Ngã", en: "Echo of the Self" }, "normal", act({ do: "search", what: { type: "fusionBase" } })),
    T(
      ["Tìm 1 quái có tên là \"Nhân vật gốc\" của 1 quái Fusion trong Extra Deck của bạn từ deck lên tay."],
      ["Add 1 monster from your Deck to your hand whose name is the base character of a Fusion Monster in your Extra Deck."],
    ),
  ),
  withText(
    spell({ vi: "Dung Hợp Liều Lĩnh", en: "Reckless Fusion" }, "normal",
      onCost({ when: "activate" }, { payLp: 1000 }, { do: "fusion", from: ["deck"] }, grant(SAME, "cannotAttack")),
    ),
    T(
      ["Trả 1000 LP: Triệu hồi Dung Hợp 1 quái Fusion, dùng nguyên liệu từ DECK của bạn (gửi chúng vào mộ). Quái đó không thể tấn công lượt này."],
      ["Pay 1000 LP: Fusion Summon 1 Fusion Monster, using materials from your Deck (send them to the GY). It cannot attack this turn."],
    ),
  ),
  withText(
    spell({ vi: "Phân Tách", en: "De-Fusion" }, "quickplay",
      act(bounce(mon("anyone", { fusion: true })), { do: "ifWasMine", actions: [summonFrom("gy", { maxLevel: 4 })] }),
    ),
    T(
      ["Đưa 1 quái Fusion trên sân về Extra Deck. Nếu đó là quái của bạn: Triệu hồi Đặc biệt 1 quái Lv 4 trở xuống từ mộ của bạn."],
      ["Return 1 Fusion Monster on the field to the Extra Deck. If it was yours: Special Summon 1 Level 4 or lower monster from your GY."],
    ),
  ),
  withText(
    spell({ vi: "Ván Cược Của Aventurine", en: "Aventurine's Gamble" }, "normal",
      act(
        roll,
        onRoll([1], damage(1000, "you")),
        onRoll([2, 3, 4, 5], { do: "damage", n: 300, player: "oneOpp", per: "roll" }),
        onRoll([6], summonFrom("deck")),
      ),
    ),
    T(
      ["Tung 1 xúc xắc. Ra 1: bạn nhận 1000 sát thương. Ra 2–5: gây sát thương bằng (kết quả × 300) cho 1 đối thủ. Ra 6: Triệu hồi Đặc biệt 1 quái từ deck của bạn."],
      ["Roll a die. On a 1: you take 1000 damage. On a 2–5: inflict (result × 300) damage to 1 opponent. On a 6: Special Summon 1 monster from your Deck."],
    ),
  ),
  withText(
    spell({ vi: "Thất Thánh Triệu Hồi", en: "Genius Invokation" }, "normal",
      act(roll, onRoll([1, 2], draw(1)), onRoll([3, 4], draw(2)), onRoll([5, 6], draw(2), heal(1000))),
    ),
    T(
      ["Tung 1 xúc xắc. Ra 1–2: rút 1 lá. Ra 3–4: rút 2 lá. Ra 5–6: rút 2 lá, rồi hồi 1000 LP."],
      ["Roll a die. 1–2: draw 1 card. 3–4: draw 2 cards. 5–6: draw 2 cards, then gain 1000 LP."],
    ),
  ),
  withText(
    spell({ vi: "Màn Sương Ảo Ảnh", en: "Veil of Illusion" }, "quickplay", act({ do: "position", target: mon("anyone", { faceUp: true }), to: "down" })),
    T(["Đổi 1 quái ngửa trên sân sang tư thế phòng thủ úp."], ["Change 1 face-up monster on the field to face-down Defense Position."]),
  ),
  withText(
    spell({ vi: "Đổi Vận", en: "Reshuffle" }, "normal", act({ do: "reshuffle" })),
    T(
      ["Mỗi người chơi bỏ toàn bộ bài trên tay, rồi rút số lá bằng số lá đã bỏ."],
      ["Each player discards their entire hand, then draws the same number of cards they discarded."],
    ),
  ),
  withText(
    spell({ vi: "Thiêu Đốt Ký Ức", en: "Memory Burn" }, "normal", act({ do: "damage", n: 300, player: "oneOpp", per: "hand" })),
    T(
      ["Gây sát thương cho 1 đối thủ bằng (300 × số lá trên tay người đó)."],
      ["Inflict damage to 1 opponent equal to 300 × the number of cards in their hand."],
    ),
  ),
  withText(
    spell({ vi: "Đại Tập Kết", en: "Full Assembly" }, "normal", act({ do: "specialSummon", from: "deck", filter: { maxLevel: 3 }, position: "def", count: 2 }, { do: "noNormalSummon" })),
    T(
      ["Triệu hồi Đặc biệt tối đa 2 quái Lv 3 trở xuống từ deck của bạn tư thế phòng thủ. Lượt này bạn không thể Triệu hồi Thường."],
      ["Special Summon up to 2 Level 3 or lower monsters from your Deck in Defense Position. You cannot Normal Summon this turn."],
    ),
  ),
  withText(
    spell({ vi: "Khế Ước Liyue", en: "Liyue Contract" }, "continuous", { kind: "passive", rule: "attackLock", n: 1500 }, on(STANDBY, { do: "upkeep", lp: 100 })),
    T(
      ["Quái có 1500 ATK trở lên không thể tuyên bố tấn công.", "Mỗi Standby Phase của bạn: trả 100 LP, hoặc phá hủy lá này."],
      ["Monsters with 1500 or more ATK cannot declare an attack.", "During each of your Standby Phases: pay 100 LP or destroy this card."],
    ),
  ),
  withText(
    spell({ vi: "Lời Thì Thầm Của Kafka", en: "Kafka's Whisper" }, "normal", act({ do: "control", target: mon("oneOpp") })),
    T(["Lấy quyền điều khiển 1 quái của 1 đối thủ đến hết lượt."], ["Take control of 1 monster an opponent controls until the end of the turn."]),
  ),
];

export const NEW_TRAPS: Card[] = [
  withText(
    trap({ vi: "Dung Hợp Khẩn Cấp", en: "Emergency Fusion" }, "normal", act({ do: "fusion", from: ["hand", "field"] })),
    T(["Triệu hồi Dung Hợp 1 quái Fusion, dùng nguyên liệu từ tay hoặc sân của bạn."], ["Fusion Summon 1 Fusion Monster, using materials from your hand or field."]),
  ),
  withText(
    trap({ vi: "Phong Ấn Nguyên Tố", en: "Elemental Seal" }, "normal", onCost(counter("spell", { byOpp: true }), { payLp: 1000 }, NEGATE)),
    T(
      ["Khi 1 đối thủ kích hoạt lá Spell: trả 1000 LP, vô hiệu lá đó và phá hủy nó."],
      ["When an opponent activates a Spell Card: pay 1000 LP; negate the activation and destroy it."],
    ),
  ),
  withText(
    trap({ vi: "Bộ Pháp Ảo Ảnh", en: "Mirage Step" }, "normal", on(OPP_ATTACK, { do: "negateAttack" }, { do: "position", target: ATTACKER, to: "down" })),
    T(
      ["Khi quái của 1 đối thủ tuyên bố tấn công bạn: đổi quái tấn công sang tư thế phòng thủ úp (đòn tấn công dừng lại)."],
      ["When an opponent's monster declares an attack on you: change the attacking monster to face-down Defense Position (the attack ends)."],
    ),
  ),
  withText(
    trap({ vi: "Lưới Điện Cao Thế", en: "Live Wire" }, "continuous", { kind: "passive", rule: "burnOppSummon", n: 300 }),
    T(
      ["Mỗi khi 1 đối thủ Triệu hồi Thường hoặc Triệu hồi Đặc biệt 1 quái: gây 300 sát thương cho người đó."],
      ["Each time an opponent Normal or Special Summons a monster: inflict 300 damage to them."],
    ),
  ),
  withText(
    trap({ vi: "Thẩm Vấn", en: "Interrogation" }, "normal", act({ do: "discardChosen", player: "oneOpp" })),
    T(["Xem tay của 1 đối thủ, chọn 1 lá để người đó bỏ vào mộ."], ["Look at 1 opponent's hand and discard 1 card from it of your choice."]),
  ),
  withText(
    trap({ vi: "Đồng Xu Định Mệnh", en: "Coin of Fate" }, "continuous",
      on(OPP_ATTACK, coin, onRoll(HEADS, { do: "zeroAtk", target: ATTACKER, until: "battle" }), onRoll(TAILS, { do: "stat", target: ATTACKER, atk: -1000, until: "turn" })),
      on(STANDBY, { do: "upkeep", lp: 500 }),
    ),
    T(
      [
        "Khi quái của 1 đối thủ tuyên bố tấn công bạn: tung 1 đồng xu. Ngửa: ATK quái tấn công thành 0 đến hết Battle Phase. Sấp: quái tấn công −1000 ATK đến hết lượt.",
        "Mỗi Standby Phase của bạn: trả 500 LP, hoặc phá hủy lá này.",
      ],
      [
        "When an opponent's monster declares an attack on you: toss a coin. Heads: the attacking monster's ATK becomes 0 until the end of the Battle Phase. Tails: it loses 1000 ATK until the end of the turn.",
        "During each of your Standby Phases: pay 500 LP or destroy this card.",
      ],
    ),
  ),
  withText(
    trap({ vi: "Bẻ Khóa Hệ Thống", en: "System Override" }, "counter", onCost(counter("spell"), { discard: 1 }, NEGATE)),
    T(
      ["Khi 1 lá Spell được kích hoạt: bỏ 1 lá trên tay, vô hiệu lá đó và phá hủy nó."],
      ["When a Spell Card is activated: discard 1 card; negate the activation, and if you do, destroy it."],
    ),
  ),
  withText(
    trap({ vi: "Gương Của Mirror Maiden", en: "Mirror Maiden's Reflection" }, "normal",
      on(OPP_ATTACK, { do: "negateAttack" }, { do: "damage", n: 1, player: "attackerController", per: "attackerAtk" }),
    ),
    T(
      ["Khi quái của 1 đối thủ tuyên bố tấn công: vô hiệu đòn tấn công đó, rồi gây sát thương bằng ATK của quái tấn công cho người tấn công."],
      ["When an opponent's monster declares an attack: negate the attack, then inflict damage equal to the attacking monster's ATK to the attacking player."],
    ),
  ),
  withText(
    trap({ vi: "Tín Hiệu Nhiễu", en: "Signal Jammer" }, "counter", onCost(counter("trap"), { payLp: 1000 }, NEGATE)),
    T(
      ["Khi 1 lá Trap được kích hoạt: trả 1000 LP, vô hiệu lá đó và phá hủy nó."],
      ["When a Trap Card is activated: pay 1000 LP; negate the activation, and if you do, destroy it."],
    ),
  ),
  withText(
    trap({ vi: "Bangboo Gỡ Bẫy", en: "Bangboo Defuser" }, "counter", on(counter("trap", { byOpp: true, battleOnly: true }), NEGATE)),
    T(
      ["Khi 1 đối thủ kích hoạt lá Trap trong Battle Phase: vô hiệu lá đó và phá hủy nó."],
      ["When an opponent activates a Trap Card during the Battle Phase: negate the activation, and if you do, destroy it."],
    ),
  ),
  withText(
    trap({ vi: "Khiên Bảo Toàn", en: "Aegis of Preservation" }, "normal", act({ do: "shield" }, grant(all("you"), "battleIndestructible"))),
    T(
      ["Lượt này bạn không nhận sát thương chiến đấu, và quái của bạn không bị phá hủy trong chiến đấu."],
      ["You take no battle damage this turn. Your monsters cannot be destroyed by battle this turn."],
    ),
  ),
];
