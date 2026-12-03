// Trap.
import {
  ATTACKER, NEGATE_ATTACK, OPPOSITE_ATTACK, OPP_ATTACK, STANDBY, SUMMONED,
  act, all, aura, banish, bounce, buff, damage, destroy, draw, grant, heal, mon, on,
  randomDiscard, recoverMon, st, summonFrom, toDef, token, trap,
} from "./build.ts";
import type { TrapCard } from "./types.ts";

export const TRAPS: TrapCard[] = [
  // ---------- Khi bị tấn công ----------
  trap({ vi: "Khiên Ngọc Nham", en: "Jade Shield" }, "normal", on(OPP_ATTACK, NEGATE_ATTACK)),
  trap({ vi: "Tường Thành Bảo Hộ", en: "Guardian Wall" }, "normal", on(OPPOSITE_ATTACK, destroy(all("opposite", { position: "atk" })))),
  trap({ vi: "Phản Đòn Hoàn Hảo", en: "Perfect Counter" }, "normal", on(OPP_ATTACK, destroy(ATTACKER))),
  trap({ vi: "Gương Phản Chiếu", en: "Reflecting Mirror" }, "normal", on(OPP_ATTACK, NEGATE_ATTACK, damage(1000, "attackerController"))),
  trap({ vi: "Băng Phong", en: "Frozen Seal" }, "normal", on(OPP_ATTACK, NEGATE_ATTACK, toDef(ATTACKER))),
  trap({ vi: "Lôi Vực", en: "Thunder Field" }, "normal", on(OPP_ATTACK, buff(ATTACKER, -1000))),
  trap({ vi: "Rút Lui Chiến Thuật", en: "Tactical Retreat" }, "normal", on(OPP_ATTACK, bounce(ATTACKER))),
  trap({ vi: "Báo Động Đỏ", en: "Red Alert" }, "normal", on(OPP_ATTACK, summonFrom("hand", { maxLevel: 4 }))),
  trap({ vi: "Phong Ấn Thời Gian", en: "Time Seal" }, "normal", on(OPP_ATTACK, NEGATE_ATTACK, grant(ATTACKER, "cannotAttack"))),
  // ---------- Khi đối thủ triệu hồi ----------
  trap({ vi: "Bẫy Hollow", en: "Hollow Trap" }, "normal", on({ when: "oppNormalSummon", minAtk: 1500 }, destroy(SUMMONED))),
  trap({ vi: "Hố Sâu Abyss", en: "Abyss Pit" }, "normal", on({ when: "oppSpecialSummon" }, destroy(SUMMONED))),
  trap({ vi: "Hồng Thủy Sấm Sét", en: "Thunder Torrent" }, "normal", on({ when: "oppSummon" }, destroy(all("everyone")))),
  trap({ vi: "Bẫy Tĩnh Điện", en: "Static Snare" }, "normal", on({ when: "oppNormalSummon" }, buff(SUMMONED, -1000, "field"))),
  // ---------- Khi quái của bạn bị phá hủy ----------
  trap({ vi: "Tiếp Viện Khẩn Cấp", en: "Emergency Backup" }, "normal", on({ when: "allyDestroyedByBattle" }, summonFrom("deck", { maxLevel: 4 }))),
  trap({ vi: "Bộc Phá", en: "Detonation" }, "normal", on({ when: "allyDestroyedByBattle" }, damage(800, "attackerController"))),
  trap({ vi: "Kho Báu Phong Ấn", en: "Sealed Treasure" }, "normal", on({ when: "allyDestroyedByBattle" }, draw(2))),
  // ---------- Dùng lúc nào cũng được ----------
  trap({ vi: "Lời Chúc Elysia", en: "Elysia's Blessing" }, "normal", act(summonFrom("gy"))),
  trap({ vi: "Hồi Hương", en: "Homecoming" }, "normal", act(recoverMon())),
  trap({ vi: "Lốc Bụi Sa Mạc", en: "Desert Dust Devil" }, "normal", act(destroy(st("anyone")))),
  trap({ vi: "Khói Mù Hollow", en: "Hollow Smoke" }, "normal", act(grant(all("you"), "battleIndestructible"))),
  trap({ vi: "Mưa Tên Băng", en: "Frostflake Volley" }, "normal", act(damage(500, "allOpp"))),
  trap({ vi: "Bẫy Đóng Băng", en: "Freeze Trap" }, "normal", act(toDef(all("opposite", { position: "atk" })))),
  trap({ vi: "Hư Không Nuốt Chửng", en: "Void Swallow" }, "normal", act(banish(mon("oneOpp")))),
  trap({ vi: "Mất Kiểm Soát Ether", en: "Ether Overload" }, "normal", act(destroy(mon("oneOpp", { position: "atk" })))),
  trap({ vi: "Ý Chí Bất Khuất", en: "Unyielding Will" }, "normal", act(buff(mon("you"), 1000))),
  trap({ vi: "Gọi Bangboo", en: "Call the Bangboo" }, "normal", act(token("Bangboo Token", "earth", 1, 0, 0, 2, "def"))),
  trap({ vi: "Lộ Bài", en: "Exposed Hand" }, "normal", act(randomDiscard())),
  trap({ vi: "Tiếp Tế", en: "Supply Drop" }, "normal", act(draw(1))),
  // ---------- Continuous Trap ----------
  trap({ vi: "Kết Giới Hồi Phục", en: "Healing Barrier" }, "continuous", on(STANDBY, heal(500))),
  trap({ vi: "Sương Mù Ăn Mòn", en: "Corrosive Mist" }, "continuous", aura(all("opposite"), -300)),
];
