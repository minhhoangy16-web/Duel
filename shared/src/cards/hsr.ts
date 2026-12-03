// Quái Honkai: Star Rail (Main Deck).
import {
  ATTACKED, ATTACKER, ATTACKS, DIES_IN_BATTLE, FLIP, KILLS, MAIN, NS, STANDBY, THIS,
  all, aura, buff, damage, destroy, grant, has, heal, mon, monster, on, onOpt, onOptCost,
  recoverSpell, searchTrap, st, summonFrom, toDef, token,
} from "./build.ts";
import type { MonsterCard } from "./types.ts";

export const HSR: MonsterCard[] = [
  // --- Trùm Lv 7 trở lên: 2 hiệu ứng ---
  monster("Acheron", "hsr", "light", 8, 3000, 2000,
    on(NS, destroy(all("opposite"))),
    on(KILLS, damage(500, "battledController")),
  ),
  monster("Jing Yuan", "hsr", "light", 7, 2600, 2200,
    on(NS, token("Lightning-Lord Token", "light", 6, 2000, 0)),
    on(STANDBY, buff(THIS, 300, "field")),
  ),
  monster("Black Swan", "hsr", "wind", 7, 2600, 2100,
    on(NS, buff(all("opposite"), -500, "field")),
    on(STANDBY, damage(300, "allOpp")),
  ),
  // --- Lv 5 đến 6 ---
  monster("Himeko", "hsr", "fire", 5, 2200, 1500, on(NS, damage(500, "allOpp"))),
  monster("Welt", "hsr", "light", 6, 2200, 1800, on(NS, toDef(all("opposite")))),
  monster("Blade", "hsr", "wind", 6, 2400, 1000, onOptCost(MAIN, { payLp: 500 }, buff(THIS, 800))),
  monster("Aventurine", "hsr", "light", 5, 2000, 2200, on(NS, grant(all("you"), "battleIndestructible"))),
  // --- Lv 4 trở xuống ---
  monster("Dan Heng", "hsr", "wind", 4, 1900, 1200),
  monster("March 7th", "hsr", "water", 3, 800, 1800, onOpt({ when: "allyAttacked" }, { do: "redirect" })),
  monster("Kafka", "hsr", "light", 4, 1500, 1300, on(NS, buff(mon("oneOpp"), -800))),
  monster("Bronya", "hsr", "wind", 4, 1400, 1400, on(NS, summonFrom("hand", { game: "hsr", maxLevel: 4 }))),
  monster("Silver Wolf", "hsr", "dark", 4, 1300, 1100, on(FLIP, destroy(st("anyone")))),
  monster("Firefly", "hsr", "fire", 4, 1600, 1200, on(DIES_IN_BATTLE, damage(500))),
  monster("Topaz", "hsr", "fire", 4, 1500, 1000, on(ATTACKS, damage(300))),
  monster("Clara", "hsr", "earth", 4, 1400, 1500, on(ATTACKED, damage(500, "attackerController"))),
  monster("Herta", "hsr", "water", 4, 1500, 1200, on(NS, destroy(all("opposite", { maxAtk: 1000 })))),
  monster("Asta", "hsr", "fire", 3, 1000, 1000, aura(all("you", { attribute: "fire" }), 300)),
  monster("Pela", "hsr", "water", 4, 1300, 1300, on(ATTACKS, buff(mon("oneOpp"), -500))),
  monster("Gepard", "hsr", "water", 4, 1000, 2000, on(ATTACKED, buff(ATTACKER, -800))),
  monster("Tingyun", "hsr", "light", 3, 900, 1200, onOpt(MAIN, buff(mon("you", { other: true }), 500))),
  monster("Sparkle", "hsr", "dark", 4, 1200, 1200, on(NS, searchTrap)),
  monster("Trailblazer", "hsr", "earth", 4, 1700, 1300, on(NS, recoverSpell)),
];

