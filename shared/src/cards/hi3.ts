// Quái Honkai Impact 3rd (Main Deck).
import {
  ATTACKS, BATTLED, DESTROYED, DIES_IN_BATTLE, FLIP, HITS, KILLS, MAIN, NS, THIS,
  all, aura, banish, buff, damage, destroy, draw, flipPos, has, heal, mon, monster, on, onCost, onOpt,
  st, summonFrom, toDef,
} from "./build.ts";
import type { MonsterCard } from "./types.ts";

export const HI3: MonsterCard[] = [
  // --- Trùm Lv 7 trở lên: 2 hiệu ứng ---
  monster("Kevin", "hi3", "fire", 8, 3000, 2500,
    on(NS, destroy(all("everyone", { other: true }))),
    has("stImmune"),
  ),
  monster("Durandal", "hi3", "earth", 7, 2700, 2000,
    on(NS, destroy(st("anyone"))),
    has("doubleAttack"),
  ),
  monster("Elysia", "hi3", "water", 7, 2500, 2200,
    on(NS, heal(1000), buff(all("you"), 500)),
    on(DESTROYED, summonFrom("gy", { maxLevel: 4 })),
  ),
  // --- Lv 5 đến 6 ---
  monster("Aponia", "hi3", "dark", 5, 2000, 2000, onOpt(MAIN, flipPos(mon("oneOpp")))),
  monster("Murata Himeko", "hi3", "fire", 5, 2100, 1500, on(DIES_IN_BATTLE, destroy(BATTLED))),
  monster("Kalpas", "hi3", "fire", 6, 2400, 1200, onCost(ATTACKS, { payLp: 500 }, buff(THIS, 600))),
  monster("Sirin", "hi3", "dark", 5, 2000, 1500, on(NS, banish(st("anyone")))),
  // --- Lv 4 trở xuống ---
  monster("Kiana", "hi3", "light", 4, 1700, 1000, on(DIES_IN_BATTLE, draw(1))),
  monster("Raiden Mei", "hi3", "light", 4, 1600, 1200, on(ATTACKS, buff(THIS, 400))),
  monster("Fu Hua", "hi3", "fire", 4, 1500, 1600, has("battleIndestructibleOnce")),
  monster("Seele", "hi3", "dark", 3, 1000, 1000, on(DESTROYED, summonFrom("hand", { maxLevel: 4 }))),
  monster("Theresa", "hi3", "water", 4, 1200, 1500, aura(all("you", { game: "hi3", other: true }), 200)),
  monster("Rita", "hi3", "water", 4, 1500, 1300, on(NS, toDef(mon("oneOpp", { position: "atk" })))),
  monster("Mobius", "hi3", "dark", 4, 1300, 1200, on(FLIP, buff(mon("oneOpp"), -1000, "field"))),
  monster("Eden", "hi3", "light", 3, 1000, 1000, onOpt(MAIN, buff(all("you"), 300))),
  monster("Griseo", "hi3", "earth", 3, 600, 1500, on(FLIP, summonFrom("gy", { maxLevel: 4 }))),
  monster("Pardofelis", "hi3", "earth", 3, 1000, 800, on(HITS, draw(1))),
  monster("Sakura", "hi3", "water", 4, 1800, 800, on(KILLS, damage(300, "battledController"))),
];

