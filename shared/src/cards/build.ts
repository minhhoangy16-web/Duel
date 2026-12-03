// Hàm viết tắt để khai báo lá bài gọn hơn.
import type {
  Ability,
  Action,
  Attribute,
  Cost,
  Effect,
  FusionCard,
  FusionMaterial,
  Game,
  MonsterCard,
  MonsterFilter,
  PlayerRef,
  Side,
  SpellCard,
  Target,
  TrapCard,
  Trigger,
} from "./types.ts";

export const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function monster(
  name: string,
  game: Game,
  attribute: Attribute,
  level: number,
  atk: number,
  def: number,
  ...effects: Effect[]
): MonsterCard {
  return { id: slug(name), type: "monster", name: { vi: name, en: name }, game, attribute, level, atk, def, effects };
}

export function fusion(
  name: string,
  game: Game,
  attribute: Attribute,
  level: number,
  atk: number,
  def: number,
  base: string,
  materials: FusionMaterial[],
  ...effects: Effect[]
): FusionCard {
  return { id: slug(name), type: "fusion", name: { vi: name, en: name }, game, attribute, level, atk, def, base, materials, effects };
}

type Names = string | { vi: string; en: string };
const names = (n: Names) => (typeof n === "string" ? { vi: n, en: n } : n);

export function spell(n: Names, subtype: SpellCard["subtype"], ...effects: Effect[]): SpellCard {
  const nm = names(n);
  return { id: slug(nm.en), type: "spell", subtype, name: nm, effects };
}

export function equip(n: Names, equipFilter: MonsterFilter | undefined, ...effects: Effect[]): SpellCard {
  const nm = names(n);
  return { id: slug(nm.en), type: "spell", subtype: "equip", name: nm, effects, ...(equipFilter ? { equipFilter } : {}) };
}

export function trap(n: Names, subtype: TrapCard["subtype"], ...effects: Effect[]): TrapCard {
  const nm = names(n);
  return { id: slug(nm.en), type: "trap", subtype, name: nm, effects };
}

// ---------- Hiệu ứng ----------

export function on(trigger: Trigger, ...actions: Action[]): Effect {
  return { kind: "trigger", trigger, actions };
}
export function onOpt(trigger: Trigger, ...actions: Action[]): Effect {
  return { kind: "trigger", trigger, oncePerTurn: true, actions };
}
export function onCost(trigger: Trigger, cost: Cost, ...actions: Action[]): Effect {
  return { kind: "trigger", trigger, cost, actions };
}
export function onOptCost(trigger: Trigger, cost: Cost, ...actions: Action[]): Effect {
  return { kind: "trigger", trigger, oncePerTurn: true, cost, actions };
}
/** Spell/Trap không cần điều kiện. */
export const act = (...actions: Action[]): Effect => on({ when: "activate" }, ...actions);
export const has = (ability: Ability): Effect => ({ kind: "static", target: THIS, ability });
export const aura = (target: Target, atk?: number, def?: number, ability?: Ability): Effect => ({
  kind: "static",
  target,
  ...(atk ? { atk } : {}),
  ...(def ? { def } : {}),
  ...(ability ? { ability } : {}),
});

// Khi nào
export const NS: Trigger = { when: "normalSummon" };
export const SS: Trigger = { when: "specialSummon" };
export const FLIP: Trigger = { when: "flip" };
export const DESTROYED: Trigger = { when: "destroyed" };
export const DIES_IN_BATTLE: Trigger = { when: "destroyedByBattle" };
export const KILLS: Trigger = { when: "destroysByBattle" };
export const HITS: Trigger = { when: "battleDamage" };
export const ATTACKS: Trigger = { when: "attacks" };
export const ATTACKED: Trigger = { when: "attacked" };
export const STANDBY: Trigger = { when: "standby" };
export const MAIN: Trigger = { when: "ignition" };
export const OPP_ATTACK: Trigger = { when: "oppAttack" };
export const OPPOSITE_ATTACK: Trigger = { when: "oppAttack", by: "opposite" };

// Lên ai
export const THIS: Target = { kind: "this" };
export const EQUIPPED: Target = { kind: "equipped" };
export const BATTLED: Target = { kind: "battled" };
export const ATTACKER: Target = { kind: "attacker" };
export const SUMMONED: Target = { kind: "summoned" };
export const SAME: Target = { kind: "same" };
export const mon = (side: Side, filter?: MonsterFilter, count: number | "all" = 1): Target => ({
  kind: "monster",
  side,
  count,
  ...(filter ? { filter } : {}),
});
export const all = (side: Side, filter?: MonsterFilter): Target => mon(side, filter, "all");
export const st = (side: Side, count: number | "all" = 1, faceDown = false): Target => ({
  kind: "spellTrap",
  side,
  count,
  ...(faceDown ? { faceDown } : {}),
});

// Làm gì
export const draw = (n: number): Action => ({ do: "draw", n });
export const discard = (n: number): Action => ({ do: "discard", n });
export const heal = (n: number): Action => ({ do: "heal", n });
export const damage = (n: number, player: PlayerRef = "oneOpp"): Action => ({ do: "damage", n, player });
export const destroy = (target: Target): Action => ({ do: "destroy", target });
export const bounce = (target: Target): Action => ({ do: "bounce", target });
export const banish = (target: Target): Action => ({ do: "banish", target });
export const buff = (target: Target, atk: number, until: "turn" | "field" = "turn"): Action => ({ do: "stat", target, atk, until });
export const buffDef = (target: Target, def: number, until: "turn" | "field" = "turn"): Action => ({ do: "stat", target, def, until });
export const toDef = (target: Target): Action => ({ do: "position", target, to: "def" });
export const toAtk = (target: Target): Action => ({ do: "position", target, to: "atk" });
export const flipPos = (target: Target): Action => ({ do: "position", target, to: "switch" });
export const grant = (target: Target, ability: Ability): Action => ({ do: "grant", target, ability });
export const searchMon = (filter?: MonsterFilter): Action => ({ do: "search", what: { type: "monster", ...(filter ? { filter } : {}) } });
export const searchSpell: Action = { do: "search", what: { type: "spell" } };
export const searchTrap: Action = { do: "search", what: { type: "trap" } };
export const recoverMon = (filter?: MonsterFilter): Action => ({ do: "recover", what: { type: "monster", ...(filter ? { filter } : {}) } });
export const recoverSpell: Action = { do: "recover", what: { type: "spell" } };
export const summonFrom = (from: "hand" | "gy" | "deck" | "handOrGy", filter?: MonsterFilter, position?: "atk" | "def"): Action => ({
  do: "specialSummon",
  from,
  ...(filter ? { filter } : {}),
  ...(position ? { position } : {}),
});
export const token = (name: string, attribute: Attribute, level: number, atk: number, def: number, count = 1, position: "atk" | "def" = "atk"): Action => ({
  do: "token",
  name,
  attribute,
  level,
  atk,
  def,
  count,
  position,
});
export const randomDiscard = (player: PlayerRef = "oneOpp"): Action => ({ do: "discardRandom", player });
export const NEGATE_ATTACK: Action = { do: "negateAttack" };
export const REDIRECT: Action = { do: "redirect" };
