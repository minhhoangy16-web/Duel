// Sinh chữ trên bài (tiếng Việt và tiếng Anh) từ các khối hiệu ứng.
import type {
  Ability,
  Action,
  Attribute,
  Card,
  CardQuery,
  Cost,
  Effect,
  FusionMaterial,
  Game,
  Lang,
  MonsterFilter,
  PlayerRef,
  Side,
  Target,
  Trigger,
} from "./types.ts";

export const GAME_NAMES: Record<Game, string> = {
  genshin: "Genshin",
  hsr: "Star Rail",
  hi3: "Honkai 3rd",
  zzz: "ZZZ",
};

export const ATTRIBUTE_NAMES: Record<Attribute, Record<Lang, string>> = {
  fire: { vi: "LỬA", en: "FIRE" },
  water: { vi: "NƯỚC", en: "WATER" },
  wind: { vi: "GIÓ", en: "WIND" },
  earth: { vi: "ĐẤT", en: "EARTH" },
  light: { vi: "ÁNH SÁNG", en: "LIGHT" },
  dark: { vi: "BÓNG TỐI", en: "DARK" },
};

const SIDE: Record<Side, Record<Lang, string>> = {
  you: { vi: "của bạn", en: "you control" },
  oneOpp: { vi: "của 1 đối thủ", en: "an opponent controls" },
  opposite: { vi: "của người đối diện", en: "the opposite player controls" },
  allOpp: { vi: "của mọi đối thủ", en: "your opponents control" },
  anyone: { vi: "trên sân", en: "on the field" },
  everyone: { vi: "trên sân", en: "on the field" },
};

const PLAYER: Record<PlayerRef, Record<Lang, string>> = {
  you: { vi: "bạn", en: "yourself" },
  oneOpp: { vi: "1 đối thủ", en: "1 opponent" },
  opposite: { vi: "người đối diện", en: "the opposite player" },
  allOpp: { vi: "mọi đối thủ", en: "each opponent" },
  battledController: { vi: "chủ quái đó", en: "that monster's controller" },
  attackerController: { vi: "người tấn công", en: "the attacking player" },
  damaged: { vi: "đối thủ đó", en: "that opponent" },
};

const ABILITY: Record<Ability, Record<Lang, string>> = {
  piercing: { vi: "gây sát thương xuyên thủ", en: "inflicts piercing battle damage" },
  doubleAttack: { vi: "được tấn công 2 lần mỗi Battle Phase", en: "can make 2 attacks each Battle Phase" },
  directAttack: { vi: "được tấn công trực tiếp", en: "can attack directly" },
  battleIndestructible: { vi: "không bị phá hủy trong chiến đấu", en: "cannot be destroyed by battle" },
  battleIndestructibleOnce: {
    vi: "không bị phá hủy trong chiến đấu lần đầu mỗi lượt",
    en: "cannot be destroyed by battle the first time each turn",
  },
  stImmune: { vi: "không bị phá hủy bởi Spell/Trap", en: "cannot be destroyed by Spell/Trap effects" },
  cannotAttackDirect: { vi: "không thể tấn công trực tiếp", en: "cannot attack directly" },
  cannotAttack: { vi: "không thể tấn công", en: "cannot attack" },
  fusionSubstitute: { vi: "thay được cho 1 nguyên liệu Dung Hợp có tên", en: "can substitute for 1 named Fusion Material" },
};

/** Sửa động từ tiếng Anh khi chủ ngữ là số nhiều ("all monsters gain"). */
const isPlural = (t: Target) => (t.kind === "monster" || t.kind === "spellTrap") && t.count !== 1;
const agree = (t: Target, text: string, lang: Lang) =>
  lang === "en" && isPlural(t) ? text.replace(/\b(gains|loses|inflicts)\b/g, (w) => w.slice(0, -1)) : text;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const num = (n: number) => String(n);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---------- Quái và bộ lọc ----------

function filterVi(f: MonsterFilter = {}): { pre: string; post: string } {
  const pre: string[] = [];
  const post: string[] = [];
  if (f.game) pre.push(GAME_NAMES[f.game]);
  if (f.attribute) pre.push(ATTRIBUTE_NAMES[f.attribute].vi);
  if (f.other) pre.push("khác");
  if (f.position) post.push(f.position === "atk" ? "tư thế tấn công" : "tư thế phòng thủ");
  if (f.minLevel !== undefined) post.push(`Lv ${f.minLevel} trở lên`);
  if (f.maxLevel !== undefined) post.push(`Lv ${f.maxLevel} trở xuống`);
  if (f.minAtk !== undefined) post.push(`có ${num(f.minAtk)} ATK trở lên`);
  if (f.maxAtk !== undefined) post.push(`có ${num(f.maxAtk)} ATK trở xuống`);
  return { pre: pre.join(" "), post: post.join(" ") };
}

function filterEn(f: MonsterFilter = {}): { pre: string; post: string } {
  const pre: string[] = [];
  const post: string[] = [];
  if (f.other) pre.push("other");
  if (f.position) pre.push(f.position === "atk" ? "Attack Position" : "Defense Position");
  if (f.minLevel !== undefined) pre.push(`Level ${f.minLevel} or higher`);
  if (f.maxLevel !== undefined) pre.push(`Level ${f.maxLevel} or lower`);
  if (f.game) pre.push(GAME_NAMES[f.game]);
  if (f.attribute) pre.push(ATTRIBUTE_NAMES[f.attribute].en);
  if (f.minAtk !== undefined) post.push(`with ${num(f.minAtk)} or more ATK`);
  if (f.maxAtk !== undefined) post.push(`with ${num(f.maxAtk)} or less ATK`);
  return { pre: pre.join(" "), post: post.join(" ") };
}

/** "1 quái LỬA Lv 4 trở xuống" / "1 Level 4 or lower FIRE monster" */
function monsterPhrase(lang: Lang, count: number | "all", f?: MonsterFilter): string {
  if (f?.name) {
    return lang === "vi" ? `1 "${f.name}"` : `1 "${f.name}"`;
  }
  if (lang === "vi") {
    const { pre, post } = filterVi(f);
    const head = count === "all" ? "mọi quái" : count === 1 ? "1 quái" : `tối đa ${count} quái`;
    return [head, pre, post].filter(Boolean).join(" ");
  }
  const { pre, post } = filterEn(f);
  const head = count === "all" ? "all" : count === 1 ? "1" : `up to ${count}`;
  const noun = count === 1 ? "monster" : "monsters";
  return [head, pre, noun, post].filter(Boolean).join(" ");
}

export function targetText(t: Target, lang: Lang): string {
  const vi = lang === "vi";
  switch (t.kind) {
    case "this":
      return vi ? "lá này" : "this card";
    case "equipped":
      return vi ? "quái được trang bị" : "the equipped monster";
    case "battled":
      return vi ? "quái đã giao chiến với lá này" : "that monster";
    case "summoned":
    case "same":
      return vi ? "quái đó" : "that monster";
    case "attacker":
      return vi ? "quái tấn công" : "the attacking monster";
    case "monster":
      return `${monsterPhrase(lang, t.count, t.filter)} ${SIDE[t.side][lang]}`;
    case "spellTrap": {
      if (vi) {
        const head = t.count === "all" ? "mọi lá Spell/Trap" : t.count === 1 ? "1 lá Spell/Trap" : `tối đa ${t.count} lá Spell/Trap`;
        return `${head}${t.faceDown ? " úp" : ""} ${SIDE[t.side].vi}`;
      }
      const head = t.count === "all" ? "all" : t.count === 1 ? "1" : `up to ${t.count}`;
      const noun = t.count === 1 ? "Spell/Trap" : "Spells/Traps";
      return `${head}${t.faceDown ? " Set" : ""} ${noun} ${SIDE[t.side].en}`;
    }
    case "card":
      if (t.count === "all") return vi ? `mọi lá bài ${SIDE[t.side].vi}` : `all cards ${SIDE[t.side].en}`;
      if (t.count === 1) return vi ? `1 lá bài ${SIDE[t.side].vi}` : `1 card ${SIDE[t.side].en}`;
      return vi ? `tối đa ${t.count} lá bài ${SIDE[t.side].vi}` : `up to ${t.count} cards ${SIDE[t.side].en}`;
  }
}

function queryText(q: CardQuery, lang: Lang): string {
  if (q.type === "spell") return lang === "vi" ? "1 lá Spell" : "1 Spell";
  if (q.type === "trap") return lang === "vi" ? "1 lá Trap" : "1 Trap";
  if (q.type === "fusionSpell") return lang === "vi" ? "1 lá Spell Dung Hợp" : "1 Fusion Spell";
  if (q.type === "fusionBase") return lang === "vi" ? "1 nhân vật gốc của quái Fusion trong Extra Deck" : "1 base character of a Fusion Monster in your Extra Deck";
  return monsterPhrase(lang, 1, q.filter);
}

// ---------- Hành động ----------

function statText(lang: Lang, n: number, stat: "ATK" | "DEF"): string {
  if (lang === "vi") return `${n >= 0 ? "+" : "−"}${num(Math.abs(n))} ${stat}`;
  return `${n >= 0 ? "gains" : "loses"} ${num(Math.abs(n))} ${stat}`;
}

function actionText(a: Action, lang: Lang): string {
  const vi = lang === "vi";
  switch (a.do) {
    case "draw":
      return vi ? `rút ${a.n} lá` : `draw ${plural(a.n, "card")}`;
    case "discard":
      return vi ? `bỏ ${a.n} lá trên tay` : `discard ${plural(a.n, "card")}`;
    case "search":
      return vi ? `tìm ${queryText(a.what, lang)} từ deck lên tay` : `add ${queryText(a.what, lang)} from your Deck to your hand`;
    case "recover":
      return vi ? `lấy ${queryText(a.what, lang)} từ mộ của bạn về tay` : `add ${queryText(a.what, lang)} from your GY to your hand`;
    case "discardRandom":
      return vi ? `${PLAYER[a.player].vi} bỏ 1 lá ngẫu nhiên trên tay` : `${PLAYER[a.player].en} discards 1 random card`;
    case "damage":
      if (a.per) return vi ? `gây sát thương cho ${PLAYER[a.player].vi}` : `inflict damage to ${PLAYER[a.player].en}`;
      return vi ? `gây ${num(a.n)} sát thương cho ${PLAYER[a.player].vi}` : `inflict ${num(a.n)} damage to ${PLAYER[a.player].en}`;
    case "heal":
      return vi ? `hồi ${num(a.n)} LP` : `gain ${num(a.n)} LP`;
    case "destroy":
      return vi ? `phá hủy ${targetText(a.target, lang)}` : `destroy ${targetText(a.target, lang)}`;
    case "bounce":
      // Quái của chính bạn thì "về tay bạn"; của người khác thì nói rõ "về tay chủ nó".
      if (vi) return `đưa ${targetText(a.target, lang)} về tay ${a.target.kind === "monster" && a.target.side === "you" ? "bạn" : "chủ nó"}`;
      return `return ${targetText(a.target, lang)} to the hand`;
    case "banish":
      return vi ? `trục xuất ${targetText(a.target, lang)}` : `banish ${targetText(a.target, lang)}`;
    case "stat": {
      const parts: string[] = [];
      if (a.atk) parts.push(statText(lang, a.atk, "ATK"));
      if (a.def) parts.push(statText(lang, a.def, "DEF"));
      const who = targetText(a.target, lang);
      if (vi) return `${who} ${parts.join(", ")}${a.until === "turn" ? " đến hết lượt" : ""}`;
      return agree(a.target, `${who} ${parts.join(" and ")}${a.until === "turn" ? " until the end of this turn" : ""}`, lang);
    }
    case "position": {
      const who = targetText(a.target, lang);
      if (vi) {
        if (a.to === "switch") return `đổi tư thế ${who}`;
        if (a.to === "down") return `đổi ${who} sang tư thế phòng thủ úp`;
        return `đổi ${who} sang tư thế ${a.to === "atk" ? "tấn công" : "phòng thủ"}`;
      }
      if (a.to === "switch") return `change the battle position of ${who}`;
      if (a.to === "down") return `change ${who} to face-down Defense Position`;
      return `change ${who} to ${a.to === "atk" ? "Attack" : "Defense"} Position`;
    }
    case "specialSummon": {
      const from = {
        hand: { vi: "tay", en: "hand" },
        gy: { vi: "mộ", en: "GY" },
        deck: { vi: "deck", en: "Deck" },
        handOrGy: { vi: "tay hoặc mộ", en: "hand or GY" },
        gyOrDeck: { vi: "mộ hoặc deck", en: "GY or Deck" },
        anyGy: { vi: "mộ của bất kỳ ai", en: "any GY" },
        this: { vi: "mộ", en: "GY" },
      }[a.from];
      if (a.from === "this") return vi ? "Triệu hồi Đặc biệt lá này" : "Special Summon this card";
      const what = monsterPhrase(lang, 1, a.filter);
      const pos = a.position
        ? vi
          ? ` tư thế ${a.position === "atk" ? "tấn công" : "phòng thủ"}`
          : ` in ${a.position === "atk" ? "Attack" : "Defense"} Position`
        : "";
      return vi ? `Triệu hồi Đặc biệt ${what} từ ${from.vi} của bạn${pos}` : `Special Summon ${what} from your ${from.en}${pos}`;
    }
    case "token": {
      const attr = ATTRIBUTE_NAMES[a.attribute][lang];
      if (vi) {
        return `Triệu hồi Đặc biệt ${a.count} "${a.name}" (${attr}, Lv ${a.level}, ${a.atk} / ${a.def}) tư thế ${a.position === "atk" ? "tấn công" : "phòng thủ"}`;
      }
      return `Special Summon ${a.count} "${a.name}" (${attr}/Level ${a.level}/ATK ${a.atk}/DEF ${a.def}) in ${a.position === "atk" ? "Attack" : "Defense"} Position`;
    }
    case "fusion": {
      const places = a.from.map((p) => ({ hand: { vi: "tay", en: "hand" }, field: { vi: "sân", en: "field" }, deck: { vi: "deck", en: "Deck" } })[p][lang]);
      const joined = vi ? places.join(", ").replace(/, ([^,]*)$/, " hoặc $1") : places.join(", ").replace(/, ([^,]*)$/, " or $1");
      const g = a.game ? ` ${GAME_NAMES[a.game]}` : "";
      if (a.banishGy) {
        return vi
          ? `Triệu hồi Dung Hợp 1 quái Fusion${g}, dùng nguyên liệu từ ${joined} của bạn, hoặc trục xuất nguyên liệu từ mộ của bạn`
          : `Fusion Summon 1${g} Fusion Monster, using materials from your ${joined}, or by banishing materials from your GY`;
      }
      return vi
        ? `Triệu hồi Dung Hợp 1 quái Fusion${g}, dùng nguyên liệu từ ${joined} của bạn`
        : `Fusion Summon 1${g} Fusion Monster, using materials from your ${joined}`;
    }
    case "burnIfMonster":
      return vi
        ? "nếu lá đó là quái ngửa, gây sát thương bằng ATK của quái đó cho chủ nó"
        : "if it was a face-up monster, inflict damage equal to its ATK to its controller";
    case "negateAttack":
      return vi ? "vô hiệu đòn tấn công đó" : "negate that attack";
    case "redirect":
      return vi ? "đổi mục tiêu tấn công sang lá này" : "change the attack target to this card";
    case "grant": {
      const who = targetText(a.target, lang);
      return vi ? `${who} ${ABILITY[a.ability].vi} đến hết lượt` : agree(a.target, `${who} ${ABILITY[a.ability].en} until the end of this turn`, lang);
    }
    case "roll":
      return vi ? (a.coin ? "tung 1 đồng xu" : "tung 1 xúc xắc") : a.coin ? "toss a coin" : "roll a die";
    case "onRoll":
      return joinActions(a.actions.map((x) => actionText(x, lang)), lang);
    case "lookTop":
      return vi ? `xem ${a.n} lá trên cùng deck, lấy 1 lá lên tay, còn lại vào mộ` : `look at the top ${a.n} cards of your Deck, add 1 to your hand, and send the rest to the GY`;
    case "mill":
      return vi ? `gửi ${a.n} lá trên cùng deck của bạn vào mộ` : `send the top ${a.n} cards of your Deck to the GY`;
    case "discardChosen":
      return vi ? `xem tay ${PLAYER[a.player].vi}, chọn 1 lá để bỏ` : `look at the hand of ${PLAYER[a.player].en} and discard 1 card of your choice`;
    case "control":
      return vi ? `lấy quyền điều khiển ${targetText(a.target, lang)} đến hết lượt` : `take control of ${targetText(a.target, lang)} until the end of this turn`;
    case "reshuffle":
      return vi ? "mỗi người bỏ hết bài trên tay rồi rút lại bằng số đó" : "each player discards their hand, then draws that many cards";
    case "negateActivation":
      return vi ? "vô hiệu lá đó và phá hủy nó" : "negate the activation and destroy it";
    case "shield":
      return vi ? "lượt này bạn không nhận sát thương chiến đấu" : "you take no battle damage this turn";
    case "noNormalSummon":
      return vi ? "lượt này bạn không thể Triệu hồi Thường" : "you cannot Normal Summon this turn";
    case "upkeep":
      return vi ? `trả ${num(a.lp)} LP, hoặc phá hủy lá này` : `pay ${num(a.lp)} LP or destroy this card`;
    case "zeroAtk":
      return vi ? `ATK của ${targetText(a.target, lang)} thành 0` : `the ATK of ${targetText(a.target, lang)} becomes 0`;
    case "ifWasMine":
      return joinActions(a.actions.map((x) => actionText(x, lang)), lang);
  }
}

// ---------- Khi nào ----------

function triggerText(t: Trigger, lang: Lang): string {
  const vi = lang === "vi";
  switch (t.when) {
    case "fusionSummon":
      return vi ? "Khi lá này được Triệu hồi Dung Hợp" : "When this card is Fusion Summoned";
    case "normalSummon":
      return vi ? "Khi lá này được Triệu hồi Thường" : "When this card is Normal Summoned";
    case "specialSummon":
      return vi ? "Khi lá này được Triệu hồi Đặc biệt" : "When this card is Special Summoned";
    case "summon":
      return vi ? "Khi lá này được Triệu hồi Thường hoặc Triệu hồi Đặc biệt" : "When this card is Normal or Special Summoned";
    case "flip":
      return "FLIP";
    case "destroyed":
      return vi ? "Khi lá này bị phá hủy" : "If this card is destroyed";
    case "destroyedByBattle":
      return vi ? "Khi lá này bị phá hủy trong chiến đấu" : "If this card is destroyed by battle";
    case "destroysByBattle":
      return vi ? "Khi lá này phá hủy quái trong chiến đấu" : "When this card destroys a monster by battle";
    case "battleDamage":
      return vi ? "Khi lá này gây sát thương chiến đấu cho 1 đối thủ" : "When this card inflicts battle damage to an opponent";
    case "attacks":
      return vi ? "Khi lá này tuyên bố tấn công" : "When this card declares an attack";
    case "attacked":
      return vi ? "Khi lá này bị tấn công" : "When this card is attacked";
    case "allyAttacked":
      return vi ? "Khi quái khác của bạn bị tấn công" : "When another monster you control is attacked";
    case "standby":
      return vi ? "Mỗi Standby Phase của bạn" : "During each of your Standby Phases";
    case "ignition":
      return vi ? "Trong Main Phase của bạn" : "During your Main Phase";
    case "activate":
      return "";
    case "oppAttack":
      if (t.by === "opposite") return vi ? "Khi quái của người đối diện tuyên bố tấn công bạn" : "When a monster the opposite player controls declares an attack on you";
      return vi ? "Khi quái của 1 đối thủ tuyên bố tấn công bạn" : "When an opponent's monster declares an attack on you";
    case "oppNormalSummon": {
      if (vi) return `Khi 1 đối thủ Triệu hồi Thường 1 quái${t.minAtk ? ` có ${num(t.minAtk)} ATK trở lên` : ""}`;
      return `When an opponent Normal Summons a monster${t.minAtk ? ` with ${num(t.minAtk)} or more ATK` : ""}`;
    }
    case "oppSpecialSummon":
      return vi ? "Khi 1 đối thủ Triệu hồi Đặc biệt 1 quái" : "When an opponent Special Summons a monster";
    case "oppSummon":
      return vi ? "Khi 1 đối thủ Triệu hồi Thường hoặc Triệu hồi Đặc biệt 1 quái" : "When an opponent Normal or Special Summons a monster";
    case "allyDestroyedByBattle":
      return vi ? "Khi 1 quái của bạn bị phá hủy trong chiến đấu" : "When a monster you control is destroyed by battle";
    case "discarded":
      return vi ? "Khi lá này bị bỏ từ tay vào mộ" : "If this card is discarded from your hand to the GY";
    case "handSummon":
      return vi ? "Bạn có thể Triệu hồi Đặc biệt lá này từ tay" : "You can Special Summon this card from your hand";
    case "cardActivated":
      return vi ? `Khi 1 lá ${t.type === "spell" ? "Spell" : "Trap"} được kích hoạt` : `When a ${t.type === "spell" ? "Spell" : "Trap"} Card is activated`;
  }
}

function costText(c: Cost, lang: Lang): string {
  if ("payLp" in c) return lang === "vi" ? `trả ${num(c.payLp)} LP` : `pay ${num(c.payLp)} LP`;
  if ("discard" in c) return lang === "vi" ? `bỏ ${c.discard} lá trên tay` : `discard ${plural(c.discard, "card")}`;
  return lang === "vi" ? `hiến tế ${c.tribute} quái khác của bạn` : `Tribute ${c.tribute} other monster${c.tribute === 1 ? "" : "s"}`;
}

function joinActions(parts: string[], lang: Lang): string {
  if (parts.length <= 1) return parts.join("");
  const last = parts[parts.length - 1];
  const head = parts.slice(0, -1).join(", ");
  return lang === "vi" ? `${head}, rồi ${last}` : `${head}, then ${last}`;
}

export function effectText(e: Effect, lang: Lang, isMonster: boolean): string {
  const vi = lang === "vi";
  if (e.kind === "passive") {
    if (e.rule === "attackLock") return vi ? `Quái có ${num(e.n)} ATK trở lên không thể tuyên bố tấn công.` : `Monsters with ${num(e.n)} or more ATK cannot declare an attack.`;
    if (e.rule === "burnOppSummon") return vi ? `Mỗi khi 1 đối thủ Triệu hồi 1 quái: gây ${num(e.n)} sát thương cho người đó.` : `Each time an opponent Summons a monster: inflict ${num(e.n)} damage to them.`;
    return vi ? `Mỗi khi 1 lá bài của đối thủ bị gửi vào mộ: gây ${num(e.n)} sát thương cho người đó.` : `Each time an opponent's card is sent to the GY: inflict ${num(e.n)} damage to them.`;
  }
  if (e.kind === "static") {
    const prefixed = isMonster && e.target.kind !== "this";
    const who = prefixed && vi ? targetText(e.target, lang) : cap(targetText(e.target, lang));
    const parts: string[] = [];
    if (e.atk) parts.push(statText(lang, e.atk, "ATK"));
    if (e.def) parts.push(statText(lang, e.def, "DEF"));
    let body: string;
    if (vi) {
      if (e.ability === "battleIndestructibleOnce") {
        // "Lần đầu mỗi lượt" đặt lên đầu câu cho dễ đọc.
        const stats = parts.join(", ");
        body = stats
          ? `${who} ${stats} và lần đầu mỗi lượt ${ABILITY[e.ability].vi.replace(/ lần đầu mỗi lượt$/, "")}.`
          : `Lần đầu mỗi lượt, ${lcFirst(who)} ${ABILITY[e.ability].vi.replace(/ lần đầu mỗi lượt$/, "")}.`;
      } else {
        body = [parts.join(", "), e.ability ? ABILITY[e.ability].vi : ""].filter(Boolean).join(" và ");
        body = `${who} ${body}.`;
      }
    } else {
      body = [parts.join(" and "), e.ability ? ABILITY[e.ability].en : ""].filter(Boolean).join(" and ");
      body = agree(e.target, `${who} ${body}.`, lang);
    }
    // Hiệu ứng duy trì của quái lên lá khác chỉ có tác dụng khi quái đó ngửa trên sân.
    if (prefixed) {
      return vi ? `Khi lá này ngửa trên sân: ${body}` : `While this card is face-up on the field: ${body}`;
    }
    return body;
  }
  let when = triggerText(e.trigger, lang);
  if (e.oncePerTurn) {
    const opt = vi ? "Mỗi lượt 1 lần" : "Once per turn";
    when = when ? `${opt}, ${vi ? lcFirst(when) : lcFirst(when)}` : opt;
  }
  let acts = e.actions.map((a) => actionText(a, lang));
  // "+1000 ATK đến hết lượt, rồi quái đó ... đến hết lượt" → gộp thành 1 vế.
  const [a0, a1] = e.actions;
  if (vi && e.actions.length === 2 && a0.do === "stat" && a0.until === "turn" && a1.do === "grant" && a1.target.kind === "same") {
    acts = [actionText(a0, lang).replace(/ đến hết lượt$/, "") + ` và ${ABILITY[a1.ability].vi} đến hết lượt`];
  }
  let body = joinActions(acts, lang);
  if (e.cost) body = vi ? `${costText(e.cost, lang)} để ${body}` : `${cap(costText(e.cost, lang))}; ${body}`;
  // Tiếng Việt viết thường sau dấu hai chấm (như các lá mẫu); tiếng Anh viết hoa như bài gốc.
  if (!when || !vi) body = cap(body);
  return when ? `${when}: ${body}.` : `${body}.`;
}

function lcFirst(s: string): string {
  // Giữ nguyên "FLIP" và các từ viết hoa riêng.
  if (/^[A-Z]{2,}/.test(s)) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function materialText(m: FusionMaterial, lang: Lang): string {
  if ("name" in m) return `"${m.name}"`;
  return monsterPhrase(lang, 1, m.filter);
}

/** Toàn bộ chữ trên bài, mỗi phần tử là 1 dòng. */
export function cardText(card: Card, lang: Lang): string[] {
  const lines: string[] = [];
  const vi = lang === "vi";
  if (card.type === "fusion") {
    lines.push(card.materials.map((m) => materialText(m, lang)).join(" + "));
  }
  if (card.type === "spell" && card.subtype === "equip" && card.equipFilter) {
    lines.push(vi ? `Chỉ trang bị cho ${monsterPhrase(lang, 1, card.equipFilter)}.` : `Equip only to ${monsterPhrase(lang, 1, card.equipFilter).replace(/^1 /, "a ")}.`);
  }
  const isMonster = card.type === "monster" || card.type === "fusion";
  if (card.text) {
    lines.push(...card.text[lang]);
    return lines;
  }
  for (const e of card.effects) lines.push(effectText(e, lang, isMonster));
  if (lines.length === 0) lines.push(vi ? "(Không hiệu ứng)" : "(No effect)");
  return lines;
}
