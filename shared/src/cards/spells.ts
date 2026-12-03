// Spell. Tên riêng trong game (Sweet Madame, Stellar Jade...) giữ nguyên ở cả 2 ngôn ngữ.
import {
  EQUIPPED, SAME, STANDBY,
  act, all, aura, banish, bounce, buff, damage, destroy, discard, draw, equip, flipPos, grant, heal,
  mon, on, randomDiscard, recoverMon, searchMon, searchSpell, spell, st, summonFrom, token,
} from "./build.ts";
import type { SpellCard } from "./types.ts";

const fusionFrom = (from: ("hand" | "field" | "deck")[], game?: "genshin" | "hsr" | "hi3" | "zzz") =>
  ({ do: "fusion", from, ...(game ? { game } : {}) }) as const;

export const SPELLS: SpellCard[] = [
  // ---------- Normal Spell: rút bài, tìm bài ----------
  spell({ vi: "Mưa Mora", en: "Mora Rain" }, "normal", act(draw(2))),
  spell({ vi: "Hộp Gacha", en: "Gacha Box" }, "normal", act(draw(3), discard(2))),
  spell({ vi: "Mì Ramen Phố Sáu", en: "Sixth Street Ramen" }, "normal", act(heal(500), draw(1))),
  spell("Stellar Jade", "normal", act(searchMon({ maxLevel: 4 }))),
  spell({ vi: "Ủy Thác Hội Mạo Hiểm", en: "Adventurers' Guild Commission" }, "normal", act(searchMon({ game: "genshin", maxLevel: 4 }))),
  spell({ vi: "Vé Tàu Astral Express", en: "Astral Express Ticket" }, "normal", act(searchMon({ game: "hsr", maxLevel: 4 }))),
  spell({ vi: "Lệnh Điều Động Valkyrie", en: "Valkyrie Deployment Order" }, "normal", act(searchMon({ game: "hi3", maxLevel: 4 }))),
  spell({ vi: "Ủy Thác Inter-Knot", en: "Inter-Knot Commission" }, "normal", act(searchMon({ game: "zzz", maxLevel: 4 }))),
  spell({ vi: "Thư Viện Sumeru", en: "Sumeru Library" }, "normal", act(searchSpell)),
  spell({ vi: "Ký Ức Vĩnh Hằng", en: "Eternal Memory" }, "normal", act(recoverMon())),
  // ---------- Normal Spell: hồi LP, sát thương ----------
  spell("Sweet Madame", "normal", act(heal(1000))),
  spell({ vi: "Lẩu Vạn Dân Đường", en: "Wanmin Hotpot" }, "normal", act(heal(2000))),
  spell("Jumpy Dumpty", "normal", act(damage(800))),
  spell({ vi: "Pháo Hoa Đêm Hội", en: "Festival Fireworks" }, "normal", act(damage(500, "allOpp"))),
  spell({ vi: "Pardofelis Ghé Thăm", en: "Pardofelis Drops By" }, "normal", act(randomDiscard())),
  // ---------- Normal Spell: loại bỏ ----------
  spell({ vi: "Sụp Đổ Hollow", en: "Hollow Collapse" }, "normal", act(destroy(all("everyone")))),
  spell({ vi: "Phán Quyết Sấm Sét", en: "Thunder Judgment" }, "normal", act(destroy(all("opposite")))),
  spell({ vi: "Thiên Phạt", en: "Heaven's Smite" }, "normal", act(destroy(mon("oneOpp")))),
  spell({ vi: "Hố Đen Hư Số", en: "Imaginary Black Hole" }, "normal", act(banish(mon("oneOpp", { maxLevel: 4 })))),
  spell({ vi: "Bão Tố Dvalin", en: "Dvalin's Storm" }, "normal", act(destroy(st("everyone", "all")))),
  spell({ vi: "Đại Hồng Thủy Fontaine", en: "Fontaine Flood" }, "normal", act(destroy(st("opposite", "all")))),
  spell({ vi: "Gió Ngược Dòng", en: "Backwind" }, "normal", act(bounce(mon("oneOpp")))),
  spell({ vi: "Thiên Hà Xoay Chuyển", en: "Galaxy Shift" }, "normal", act(flipPos(all("opposite")))),
  // ---------- Normal Spell: triệu hồi ----------
  spell({ vi: "Hoa Hồi Sinh", en: "Revival Bloom" }, "normal", act(summonFrom("gy"))),
  spell({ vi: "Dung Hợp", en: "Fusion" }, "normal", act(fusionFrom(["hand", "field"]))),
  spell("Gnosis", "normal", act(fusionFrom(["hand", "field", "deck"], "genshin"))),
  spell("Stellaron", "normal", act(fusionFrom(["hand", "field", "deck"], "hsr"))),
  spell({ vi: "Lõi Herrscher", en: "Herrscher Core" }, "normal", act(fusionFrom(["hand", "field", "deck"], "hi3"))),
  spell({ vi: "Bùng Nổ Ether", en: "Ether Surge" }, "normal", act(fusionFrom(["hand", "field", "deck"], "zzz"))),
  // ---------- Normal Spell: chiến đấu ----------
  spell({ vi: "Tuyệt Kỹ Bùng Nổ", en: "Ultimate Burst" }, "normal", act(buff(mon("you"), 1000), grant(SAME, "piercing"))),
  spell({ vi: "Đòn Liên Hoàn", en: "Chain Attack" }, "normal", act(grant(mon("you"), "doubleAttack"))),
  spell({ vi: "Đột Kích Hollow", en: "Hollow Raid" }, "normal", act(grant(mon("you", { maxLevel: 4 }), "directAttack"))),
  // ---------- Quick-Play Spell ----------
  spell({ vi: "Gió Mondstadt", en: "Mondstadt Wind" }, "quickplay", act(destroy(st("anyone")))),
  spell({ vi: "Bangboo Cứu Hộ", en: "Rescue Bangboo" }, "quickplay", act(buff(mon("you"), 700))),
  spell({ vi: "Bangboo Đồng Hành", en: "Bangboo Squad" }, "quickplay", act(token("Bangboo Token", "earth", 1, 0, 0, 3, "def"))),
  spell({ vi: "Né Đòn Hoàn Hảo", en: "Perfect Dodge" }, "quickplay", act(grant(mon("you"), "battleIndestructible"))),
  spell({ vi: "Đỡ Đòn", en: "Parry" }, "quickplay", act(buff(mon("oneOpp"), -700))),
  spell({ vi: "Dịch Chuyển Tọa Độ", en: "Teleport Waypoint" }, "quickplay", act(bounce(mon("you")))),
  // ---------- Equip Spell ----------
  equip("Mistsplitter Reforged", undefined, aura(EQUIPPED, 500)),
  equip("Primordial Jade Cutter", { game: "genshin" }, aura(EQUIPPED, 800)),
  equip({ vi: "Nón Ánh Sáng: Nhân Danh Thế Giới", en: "Light Cone: In the Name of the World" }, { game: "hsr" }, aura(EQUIPPED, 600, undefined, "piercing")),
  equip({ vi: "Stigmata Elysia", en: "Elysia Stigmata" }, { game: "hi3" }, aura(EQUIPPED, 500, undefined, "battleIndestructibleOnce")),
  equip({ vi: "W-Engine: Đệm Thép", en: "W-Engine: Steel Cushion" }, { game: "zzz" }, aura(EQUIPPED, 600, undefined, "stImmune")),
  equip({ vi: "Thương Hắc Long", en: "Black Dragon Spear" }, undefined, aura(EQUIPPED, 300, undefined, "doubleAttack")),
  // ---------- Continuous Spell ----------
  spell({ vi: "Phúc Lành Teyvat", en: "Blessing of Teyvat" }, "continuous", aura(all("you", { game: "genshin" }), 300)),
  spell("Astral Express", "continuous", aura(all("you", { game: "hsr" }), 300)),
  spell("Hyperion", "continuous", aura(all("you", { game: "hi3" }), 300)),
  spell("New Eridu", "continuous", aura(all("you", { game: "zzz" }), 300)),
  spell({ vi: "Lễ Hội Hải Đăng", en: "Lantern Rite" }, "continuous", on(STANDBY, heal(300))),
  spell({ vi: "Pháo Hoa Naganohara", en: "Naganohara Fireworks" }, "continuous", on(STANDBY, damage(200, "allOpp"))),
];

