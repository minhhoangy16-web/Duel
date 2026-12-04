// Toàn bộ cube: 180 lá gốc + 44 lá mới.
import { FUSIONS } from "./fusions.ts";
import { GENSHIN } from "./genshin.ts";
import { HI3 } from "./hi3.ts";
import { HSR } from "./hsr.ts";
import { NEW_FUSIONS, NEW_MONSTERS, NEW_SPELLS, NEW_TRAPS } from "./new44.ts";
import { SPELLS } from "./spells.ts";
import { TRAPS } from "./traps.ts";
import { ZZZ } from "./zzz.ts";
import type { Card } from "./types.ts";

export * from "./types.ts";
export { cardText, effectText, targetText, GAME_NAMES, ATTRIBUTE_NAMES } from "./text.ts";
export { slug } from "./build.ts";
export { FUSIONS, GENSHIN, HI3, HSR, SPELLS, TRAPS, ZZZ, NEW_MONSTERS, NEW_FUSIONS, NEW_SPELLS, NEW_TRAPS };

export const CUBE: Card[] = [
  ...GENSHIN, ...HSR, ...HI3, ...ZZZ, ...NEW_MONSTERS,
  ...FUSIONS, ...NEW_FUSIONS,
  ...SPELLS, ...NEW_SPELLS,
  ...TRAPS, ...NEW_TRAPS,
];

export const CARD_BY_ID: ReadonlyMap<string, Card> = new Map(CUBE.map((c) => [c.id, c]));
