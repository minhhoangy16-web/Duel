// Quái Zenless Zone Zero (Main Deck).
import {
  ATTACKS, HITS, KILLS, MAIN, NS, STANDBY,
  all, damage, destroy, draw, grant, has, mon, monster, on, onCost, onOptCost,
  randomDiscard, searchSpell, st, summonFrom, toAtk, toDef, token,
} from "./build.ts";
import type { MonsterCard } from "./types.ts";

export const ZZZ: MonsterCard[] = [
  // --- Trùm Lv 7 trở lên: 2 hiệu ứng ---
  monster("Von Lycaon", "zzz", "water", 7, 2700, 2200,
    on(NS, toDef(all("opposite"))),
    has("piercing"),
  ),
  monster("Miyabi", "zzz", "water", 8, 3000, 2300,
    on(NS, destroy({ kind: "card", side: "oneOpp", count: 2 })),
    on(KILLS, draw(1)),
  ),
  // --- Lv 5 đến 6 ---
  monster("Ellen", "zzz", "water", 5, 2100, 1300, on(KILLS, draw(1))),
  monster("Zhu Yuan", "zzz", "dark", 6, 2400, 1500, on(ATTACKS, damage(400))),
  monster("Jane Doe", "zzz", "earth", 6, 2300, 1400, on(HITS, randomDiscard("damaged"))),
  monster("Caesar", "zzz", "earth", 5, 1900, 2300, on(NS, summonFrom("gy", { game: "zzz", maxLevel: 4 }))),
  // --- Lv 4 trở xuống ---
  monster("Anby", "zzz", "light", 4, 1800, 1000, on(NS, toAtk(mon("oneOpp", { position: "def" })))),
  monster("Nicole", "zzz", "dark", 3, 1100, 900, onCost(NS, { payLp: 500 }, searchSpell)),
  monster("Billy", "zzz", "earth", 4, 1600, 800, has("doubleAttack"), has("cannotAttackDirect")),
  monster("Koleda", "zzz", "fire", 4, 1400, 1600, on(NS, destroy(st("oneOpp", 1, true)))),
  monster("Corin", "zzz", "earth", 4, 1800, 600, on(KILLS, destroy(st("oneOpp")))),
  monster("Anton", "zzz", "light", 4, 1700, 1100, onOptCost(MAIN, { payLp: 300 }, grant({ kind: "this" }, "doubleAttack"))),
  monster("Ben", "zzz", "fire", 4, 1100, 1900, has("battleIndestructible")),
  monster("Soldier 11", "zzz", "fire", 4, 1900, 1000),
  monster("Nekomata", "zzz", "earth", 4, 1200, 900, has("directAttack")),
  monster("Lucy", "zzz", "fire", 4, 1300, 1100, on(NS, token("Guard Boar Token", "fire", 2, 800, 800, 1, "def"))),
  monster("Burnice", "zzz", "fire", 4, 1500, 1000, on(STANDBY, damage(200, "allOpp"))),
];
