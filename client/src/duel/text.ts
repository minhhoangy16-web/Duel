// Chữ của màn hình bàn đấu (tiếng Việt và tiếng Anh).
import { ATTRIBUTE_NAMES, CARD_BY_ID, GAME_NAMES, cardText, type CardView, type LogEntry, type Phase, type Reason } from "@duel/shared";
import type { Lang } from "../i18n.ts";

const ui = {
  vi: {
    phases: { draw: "Draw", standby: "Standby", main1: "Main 1", battle: "Battle", main2: "Main 2", end: "End" } as Record<Phase, string>,
    turnOf: "Lượt của",
    you: "Bạn",
    left: "Bên trái",
    right: "Bên phải",
    opposite: "Đối diện",
    hand: "Tay",
    deck: "Deck",
    extra: "Extra",
    gy: "Mộ",
    banished: "Trục xuất",
    monsters: "QUÁI",
    spellTraps: "SPELL / TRAP",
    yourHand: "BÀI TRÊN TAY · bấm để chọn",
    yourField: "Sân của bạn",
    faceDown: "Úp",
    defense: "THỦ",
    empty: "Trống",
    close: "Đóng",
    detailTitle: "Chi tiết lá bài",
    promptTitle: "Câu hỏi",
    turnTag: "Đang tới lượt",
    turnNo: "Lượt",
    youLose: "Bạn đã bị loại.",
    equipTag: "+Trang bị",
    targetTag: "MỤC TIÊU",
    pileOf: "của",
    log: "NHẬT KÝ TRẬN",
    pickCard: "Bấm vào một lá để xem chi tiết.",
    confirm: "Xác nhận",
    pass: "Bỏ qua",
    waiting: "Đang chờ",
    eliminated: "Đã bị loại",
    offline: "Mất kết nối",
    winner: "thắng trận!",
    youWin: "Bạn thắng trận!",
    drawGame: "Trận hòa.",
    seconds: "giây",
    equippedTo: "Trang bị cho",
    act: {
      summon: "Triệu hồi",
      set: "Set",
      flipSummon: "Lật ngửa",
      position: "Đổi tư thế",
      activate: "Kích hoạt",
      setST: "Úp xuống",
      toBattle: "Battle Phase",
      toMain2: "Main Phase 2",
      endTurn: "Hết lượt",
      attack: "Tấn công",
      direct: "Đánh thẳng",
      pass: "Bỏ qua",
      yes: "Có",
      no: "Không",
      atk: "Tư thế tấn công",
      def: "Tư thế phòng thủ",
    } as Record<string, string>,
    reason: {
      main: "Lượt của bạn: bấm vào một lá để xem việc có thể làm.",
      battle: "Battle Phase: chọn quái để tấn công.",
      respond: "Bạn có muốn phản ứng không?",
      tribute: "Chọn {n} quái để hiến tế.",
      target: "Chọn {n} mục tiêu cho {card}.",
      chooseOpp: "Chọn 1 đối thủ cho {card}.",
      discard: "Chọn {n} lá trên tay để bỏ vào mộ.",
      endDiscard: "Trên tay quá 6 lá: chọn {n} lá để bỏ.",
      search: "Chọn 1 lá trong deck để lấy lên tay.",
      recover: "Chọn 1 lá trong mộ để lấy về tay.",
      summonCard: "Chọn quái để Triệu hồi Đặc biệt.",
      position: "Chọn tư thế cho {card}.",
      fusionMonster: "Chọn quái Fusion để triệu hồi.",
      fusionMaterial: "Chọn nguyên liệu cho {card}.",
      attackTarget: "Chọn mục tiêu tấn công cho {card}.",
      optional: "Dùng hiệu ứng của {card}?",
      equipTarget: "Chọn quái để trang bị {card}.",
      zone: "Chọn ô.",
    } as Record<string, string>,
    waitReason: {
      main: "đang hành động",
      battle: "đang chọn đòn tấn công",
      attackTarget: "đang chọn mục tiêu tấn công",
      respond: "có muốn phản ứng không",
    } as Record<string, string>,
    waitOther: "đang chọn",
  },
  en: {
    phases: { draw: "Draw", standby: "Standby", main1: "Main 1", battle: "Battle", main2: "Main 2", end: "End" } as Record<Phase, string>,
    turnOf: "Turn of",
    you: "You",
    left: "Left",
    right: "Right",
    opposite: "Opposite",
    hand: "Hand",
    deck: "Deck",
    extra: "Extra",
    gy: "GY",
    banished: "Banished",
    monsters: "MONSTERS",
    spellTraps: "SPELL / TRAP",
    yourHand: "YOUR HAND · click to select",
    yourField: "Your field",
    faceDown: "Set",
    defense: "DEF",
    empty: "Empty",
    close: "Close",
    detailTitle: "Card detail",
    promptTitle: "Prompt",
    turnTag: "Taking turn",
    turnNo: "Turn",
    youLose: "You were eliminated.",
    equipTag: "+Equip",
    targetTag: "TARGET",
    pileOf: "of",
    log: "DUEL LOG",
    pickCard: "Click a card to see its details.",
    confirm: "Confirm",
    pass: "Pass",
    waiting: "Waiting for",
    eliminated: "Eliminated",
    offline: "Disconnected",
    winner: "wins the duel!",
    youWin: "You win the duel!",
    drawGame: "The duel is a draw.",
    seconds: "s",
    equippedTo: "Equipped to",
    act: {
      summon: "Summon",
      set: "Set",
      flipSummon: "Flip Summon",
      position: "Change position",
      activate: "Activate",
      setST: "Set",
      toBattle: "Battle Phase",
      toMain2: "Main Phase 2",
      endTurn: "End turn",
      attack: "Attack",
      direct: "Direct attack",
      pass: "Pass",
      yes: "Yes",
      no: "No",
      atk: "Attack position",
      def: "Defense position",
    } as Record<string, string>,
    reason: {
      main: "Your turn: click a card to see what you can do.",
      battle: "Battle Phase: choose a monster to attack with.",
      respond: "Do you want to respond?",
      tribute: "Choose {n} monster(s) to Tribute.",
      target: "Choose {n} target(s) for {card}.",
      chooseOpp: "Choose 1 opponent for {card}.",
      discard: "Choose {n} card(s) to discard.",
      endDiscard: "More than 6 cards in hand: choose {n} to discard.",
      search: "Choose 1 card from your deck to add to your hand.",
      recover: "Choose 1 card from your GY to add to your hand.",
      summonCard: "Choose a monster to Special Summon.",
      position: "Choose a position for {card}.",
      fusionMonster: "Choose a Fusion Monster to summon.",
      fusionMaterial: "Choose materials for {card}.",
      attackTarget: "Choose an attack target for {card}.",
      optional: "Use the effect of {card}?",
      equipTarget: "Choose a monster to equip {card} to.",
      zone: "Choose a zone.",
    } as Record<string, string>,
    waitReason: {
      main: "is taking actions",
      battle: "is choosing an attack",
      attackTarget: "is choosing an attack target",
      respond: "may respond",
    } as Record<string, string>,
    waitOther: "is choosing",
  },
};

export type DuelText = (typeof ui)["vi"];
export const dt = (lang: Lang): DuelText => ui[lang];

export function cardName(id: string | null | undefined, lang: Lang, token?: CardView["token"]): string {
  if (token) return token.name;
  if (!id) return lang === "vi" ? "1 lá úp" : "a set card";
  return CARD_BY_ID.get(id)?.name[lang] ?? id;
}

export function reasonText(r: Reason, lang: Lang): string {
  const tpl = ui[lang].reason[r.key] ?? r.key;
  return tpl.replace("{n}", String(r.n ?? 1)).replace("{card}", r.cardId ? cardName(r.cardId, lang) : lang === "vi" ? "lá này" : "this card");
}

/** Chi tiết một lá để hiện ở cột bên phải. */
export function cardDetail(v: CardView, lang: Lang): { name: string; meta: string; stat: string; lines: string[] } | null {
  if (v.token) {
    return {
      name: v.token.name,
      meta: `Token · ${ATTRIBUTE_NAMES[v.token.attribute][lang]} · Lv ${v.token.level}`,
      stat: v.atk != null ? `ATK ${v.atk} · DEF ${v.def}` : "",
      lines: [],
    };
  }
  if (!v.cardId) return null;
  const c = CARD_BY_ID.get(v.cardId);
  if (!c) return null;
  if (c.type === "monster" || c.type === "fusion") {
    const atk = v.atk ?? c.atk;
    const def = v.def ?? c.def;
    return {
      name: c.name[lang],
      meta: `${GAME_NAMES[c.game]} · ${ATTRIBUTE_NAMES[c.attribute][lang]} · Lv ${c.level}${c.type === "fusion" ? " · Fusion" : ""}`,
      stat: `ATK ${atk} · DEF ${def}${atk !== c.atk || def !== c.def ? ` (${c.atk} / ${c.def})` : ""}`,
      lines: cardText(c, lang),
    };
  }
  const sub: Record<string, Record<Lang, string>> = {
    normal: { vi: "Thường", en: "Normal" },
    quickplay: { vi: "Nhanh", en: "Quick-Play" },
    equip: { vi: "Trang bị", en: "Equip" },
    continuous: { vi: "Duy trì", en: "Continuous" },
  };
  return { name: c.name[lang], meta: `${c.type === "spell" ? "Spell" : "Trap"} · ${sub[c.subtype][lang]}`, stat: "", lines: cardText(c, lang) };
}

/** Một dòng nhật ký trận. */
export function logText(e: LogEntry, lang: Lang, nameOf: (id?: string) => string): string {
  const who = nameOf(e.player);
  const card = e.cardId ? cardName(e.cardId, lang) : lang === "vi" ? "1 lá úp" : "a set card";
  const v = e.value ?? 0;
  const target = e.target ?? "";
  const vi: Record<string, string> = {
    start: `${who} đi trước.`,
    turn: `Lượt ${v}: lượt của ${who}.`,
    draw: `${who} rút ${v} lá.`,
    summon: `${who} Triệu hồi Thường ${card}.`,
    setMonster: `${who} set 1 quái.`,
    flipSummon: `${who} lật ngửa ${card}.`,
    position: `${card} của ${who} đổi sang tư thế ${target === "def" ? "phòng thủ" : "tấn công"}.`,
    setST: `${who} úp 1 lá Spell/Trap.`,
    activate: `${who} kích hoạt ${card}.`,
    trigger: `Hiệu ứng của ${card} (${who}) kích hoạt.`,
    tribute: `${who} hiến tế ${card}.`,
    discard: `${who} bỏ ${card} vào mộ.`,
    search: `${who} lấy ${card} từ deck lên tay.`,
    recover: `${who} lấy ${card} từ mộ về tay.`,
    damage: `${who} mất ${v} LP.`,
    heal: `${who} hồi ${v} LP.`,
    destroy: `${card} của ${who} bị phá hủy.`,
    bounce: `${card} của ${who} về tay.`,
    banish: `${card} của ${who} bị trục xuất.`,
    stat: `${card} của ${who} ${v >= 0 ? "+" : ""}${v}.`,
    equip: `${who} trang bị ${card} cho ${target ? cardName(target, lang) : "1 quái"}.`,
    specialSummon: `${who} Triệu hồi Đặc biệt ${card}.`,
    token: `${who} tạo ${v} ${target}.`,
    fusion: `${who} Triệu hồi Dung Hợp ${card}!`,
    negateAttack: `Đòn tấn công bị vô hiệu.`,
    redirect: `${card} nhận đòn tấn công thay.`,
    attack: `${who} tấn công ${e.target ? cardName(e.target, lang) : "1 quái úp"}.`,
    attackDirect: `${who} tấn công thẳng ${nameOf(e.target)} bằng ${card}.`,
    attackStopped: `Mục tiêu đã rời sân, đòn tấn công dừng lại.`,
    flip: `${card} của ${who} bị lật ngửa.`,
    eliminated: `${who} đã bị loại!`,
    deckOut: `${who} hết bài trong deck.`,
    concede: `${who} rời trận.`,
    win: `${who} thắng trận!`,
    drawGame: `Trận hòa.`,
  };
  const en: Record<string, string> = {
    start: `${who} goes first.`,
    turn: `Turn ${v}: ${who}'s turn.`,
    draw: `${who} draws ${v} card(s).`,
    summon: `${who} Normal Summons ${card}.`,
    setMonster: `${who} sets a monster.`,
    flipSummon: `${who} Flip Summons ${card}.`,
    position: `${who}'s ${card} changes to ${target === "def" ? "defense" : "attack"} position.`,
    setST: `${who} sets a Spell/Trap.`,
    activate: `${who} activates ${card}.`,
    trigger: `${card} (${who}) activates its effect.`,
    tribute: `${who} Tributes ${card}.`,
    discard: `${who} discards ${card}.`,
    search: `${who} adds ${card} from the deck to the hand.`,
    recover: `${who} adds ${card} from the GY to the hand.`,
    damage: `${who} loses ${v} LP.`,
    heal: `${who} gains ${v} LP.`,
    destroy: `${who}'s ${card} is destroyed.`,
    bounce: `${who}'s ${card} returns to the hand.`,
    banish: `${who}'s ${card} is banished.`,
    stat: `${who}'s ${card} ${v >= 0 ? "+" : ""}${v}.`,
    equip: `${who} equips ${card} to ${target ? cardName(target, lang) : "a monster"}.`,
    specialSummon: `${who} Special Summons ${card}.`,
    token: `${who} summons ${v} ${target}.`,
    fusion: `${who} Fusion Summons ${card}!`,
    negateAttack: `The attack is negated.`,
    redirect: `${card} takes the attack instead.`,
    attack: `${who} attacks ${e.target ? cardName(e.target, lang) : "a set monster"}.`,
    attackDirect: `${who} attacks ${nameOf(e.target)} directly with ${card}.`,
    attackStopped: `The target left the field; the attack stops.`,
    flip: `${who}'s ${card} is flipped face-up.`,
    eliminated: `${who} is eliminated!`,
    deckOut: `${who} has no cards left to draw.`,
    concede: `${who} left the duel.`,
    win: `${who} wins the duel!`,
    drawGame: `The duel is a draw.`,
  };
  return (lang === "vi" ? vi : en)[e.key] ?? e.key;
}
