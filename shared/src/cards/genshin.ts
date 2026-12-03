// Quái Genshin Impact (Main Deck).
import {
  ATTACKED, DESTROYED, DIES_IN_BATTLE, FLIP, KILLS, MAIN, NS, STANDBY, THIS,
  all, aura, bounce, buff, damage, destroy, draw, has, heal, mon, monster, on, onOpt, onOptCost,
  randomDiscard, searchMon, st, toDef, token,
} from "./build.ts";
import type { MonsterCard } from "./types.ts";

export const GENSHIN: MonsterCard[] = [
  // --- Trùm Lv 7 trở lên: 2 hiệu ứng ---
  monster("Zhongli", "genshin", "earth", 7, 2500, 2800,
    has("stImmune"),
    on(NS, destroy(mon("oneOpp")), toDef(all("opposite"))),
  ),
  monster("Raiden Shogun", "genshin", "light", 8, 3000, 2400,
    on(NS, destroy(all("opposite", { maxAtk: 2000 }))),
    has("piercing"),
  ),
  monster("Arlecchino", "genshin", "fire", 7, 2800, 1800,
    on(NS, damage(800)),
    on(KILLS, heal(800)),
  ),
  // --- Lv 5 đến 6 ---
  monster("Hu Tao", "genshin", "fire", 5, 2300, 1000,
    on(KILLS, damage(500, "battledController")),
  ),
  monster("Ganyu", "genshin", "water", 6, 2400, 1400,
    onOpt(MAIN, damage(300)),
  ),
  monster("Eula", "genshin", "water", 6, 2400, 1800,
    on(NS, destroy(mon("oneOpp", { position: "def" }))),
  ),
  // --- Lv 4 trở xuống ---
  monster("Diluc", "genshin", "fire", 4, 1800, 1200, has("piercing")),
  monster("Xiangling", "genshin", "fire", 3, 1200, 800, on(NS, damage(400))),
  monster("Barbara", "genshin", "water", 2, 600, 1200, on(STANDBY, heal(300))),
  monster("Fischl", "genshin", "light", 4, 1500, 1000, on(NS, token("Oz Token", "light", 1, 800, 0))),
  monster("Venti", "genshin", "wind", 4, 1500, 1200, onOpt(MAIN, bounce(st("oneOpp", 1, true)))),
  monster("Nahida", "genshin", "earth", 4, 1400, 1600, on(NS, randomDiscard())),
  monster("Furina", "genshin", "water", 4, 1200, 1600, onOptCost(MAIN, { payLp: 500 }, buff(all("you"), 500))),
  monster("Childe", "genshin", "water", 4, 1700, 1000, on(KILLS, buff(THIS, 300, "field"))),
  monster("Amber", "genshin", "fire", 4, 1900, 1000),
  monster("Noelle", "genshin", "earth", 4, 1000, 1900, on(ATTACKED, heal(500))),
  monster("Klee", "genshin", "fire", 2, 800, 500, on(FLIP, destroy(mon("oneOpp")))),
  monster("Xingqiu", "genshin", "water", 4, 1400, 1400, on(DIES_IN_BATTLE, searchMon({ attribute: "water", maxLevel: 4 }))),
  monster("Bennett", "genshin", "fire", 4, 1300, 1300, onOpt(MAIN, buff(mon("you"), 400), heal(300))),
  monster("Sucrose", "genshin", "wind", 3, 1100, 1000, on(FLIP, bounce(mon("oneOpp")))),
  monster("Mona", "genshin", "water", 4, 1300, 1200, on(FLIP, draw(1))),
  monster("Albedo", "genshin", "earth", 4, 1200, 1700, on(DESTROYED, token("Solar Isotoma Token", "earth", 1, 0, 1500, 1, "def"))),
  monster("Jean", "genshin", "wind", 4, 1600, 1200, aura(all("you", { game: "genshin", other: true }), 200)),
];

