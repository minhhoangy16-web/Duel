// Kiểu dữ liệu của lá bài. Mỗi hiệu ứng được ghép từ các "khối" nhỏ
// (khi nào + chi phí + làm gì + lên ai). Chữ in trên bài được sinh tự động
// từ các khối này (xem text.ts), nên luật chơi và chữ trên bài luôn khớp nhau.

export type Game = "genshin" | "hsr" | "hi3" | "zzz";
export type Attribute = "fire" | "water" | "wind" | "earth" | "light" | "dark";
export type Lang = "vi" | "en";

/** Bài thuộc về ai. */
export type Side =
  | "you" // của bạn
  | "oneOpp" // của 1 đối thủ (bạn chọn đối thủ)
  | "opposite" // của người đối diện
  | "allOpp" // của mọi đối thủ
  | "anyone" // của bất kỳ ai (bạn chọn 1 lá trên sân)
  | "everyone"; // của mọi người chơi, kể cả bạn

export interface MonsterFilter {
  game?: Game;
  attribute?: Attribute;
  name?: string; // đúng tên lá này
  other?: boolean; // không tính lá đang dùng hiệu ứng
  position?: "atk" | "def";
  maxLevel?: number;
  minLevel?: number;
  maxAtk?: number;
  minAtk?: number;
  faceUp?: boolean; // chỉ quái ngửa
  fusion?: boolean; // chỉ quái Fusion
}

export type Target =
  | { kind: "this" }
  /** upTo: chọn từ 0 tới count lá. */
  | { kind: "monster"; side: Side; count: number | "all"; filter?: MonsterFilter; upTo?: boolean }
  | { kind: "spellTrap"; side: Side; count: number | "all"; faceDown?: boolean }
  | { kind: "card"; side: Side; count: number | "all" }
  | { kind: "equipped" } // quái được trang bị lá này
  | { kind: "battled" } // quái vừa chiến đấu với lá này
  | { kind: "attacker" } // quái đang tấn công
  | { kind: "summoned" } // quái vừa được triệu hồi (dùng cho Trap)
  | { kind: "same" }; // cùng quái đã chọn ở hành động trước

export type PlayerRef =
  | "you"
  | "oneOpp"
  | "opposite"
  | "allOpp"
  | "battledController" // chủ của quái vừa chiến đấu với lá này
  | "attackerController" // người đang tấn công
  | "damaged"; // người vừa nhận sát thương chiến đấu

/** Lá bài cần tìm trong deck hoặc mộ. */
export type CardQuery =
  | { type: "monster"; filter?: MonsterFilter }
  | { type: "spell" }
  | { type: "trap" }
  | { type: "fusionSpell" } // lá Spell Dung Hợp
  | { type: "fusionBase" }; // quái là nhân vật gốc của 1 quái Fusion trong Extra Deck của bạn

export type Ability =
  | "piercing" // gây sát thương xuyên thủ
  | "doubleAttack" // tấn công 2 lần mỗi Battle Phase
  | "directAttack" // được tấn công trực tiếp
  | "battleIndestructible" // không bị phá hủy trong chiến đấu
  | "battleIndestructibleOnce" // mỗi lượt 1 lần, không bị phá hủy trong chiến đấu
  | "stImmune" // không bị phá hủy bởi Spell/Trap
  | "cannotAttackDirect"
  | "cannotAttack"
  | "fusionSubstitute"; // thay cho 1 nguyên liệu Dung Hợp có tên

export type Duration = "turn" | "field" | "battle";

export type Action =
  | { do: "draw"; n: number }
  | { do: "discard"; n: number } // bạn bỏ n lá trên tay (tự chọn)
  | { do: "search"; what: CardQuery } // từ deck lên tay
  | { do: "recover"; what: CardQuery } // từ mộ của bạn về tay
  | { do: "discardRandom"; player: PlayerRef }
  /** per: nhân n với kết quả xúc xắc / số lá trên tay người nhận / ATK quái tấn công (n = 1). */
  | { do: "damage"; n: number; player: PlayerRef; per?: "roll" | "hand" | "attackerAtk" }
  | { do: "heal"; n: number }
  | { do: "destroy"; target: Target }
  | { do: "bounce"; target: Target } // về tay chủ nó
  | { do: "banish"; target: Target }
  | { do: "stat"; target: Target; atk?: number; def?: number; until: Duration }
  /** "down": tư thế phòng thủ úp. */
  | { do: "position"; target: Target; to: "atk" | "def" | "switch" | "down" }
  /** from "this": chính lá này (vd: từ mộ); "anyGy": mộ của bất kỳ ai. count: tối đa bao nhiêu lá. */
  | { do: "specialSummon"; from: SummonFrom; filter?: MonsterFilter; position?: "atk" | "def"; count?: number }
  | { do: "token"; name: string; attribute: Attribute; level: number; atk: number; def: number; count: number; position: "atk" | "def" }
  /** banishGy: có thể trục xuất nguyên liệu từ mộ của bạn thay vì dùng từ tay/sân. */
  | { do: "fusion"; from: ("hand" | "field" | "deck")[]; game?: Game; banishGy?: boolean }
  | { do: "burnIfMonster" } // nếu lá vừa phá hủy là quái ngửa: gây sát thương bằng ATK của nó cho chủ nó
  | { do: "negateAttack" }
  | { do: "redirect" } // đổi mục tiêu tấn công sang lá này
  | { do: "grant"; target: Target; ability: Ability } // đến hết lượt
  // ----- Cơ chế thêm cho 44 lá mới -----
  | { do: "roll"; coin?: boolean } // tung xúc xắc (1–6) hoặc đồng xu (1 = ngửa, 2 = sấp)
  | { do: "onRoll"; values: number[]; actions: Action[] } // nếu kết quả vừa tung nằm trong values
  | { do: "lookTop"; n: number } // xem n lá trên cùng deck, lấy 1 lên tay, còn lại vào mộ
  | { do: "mill"; n: number; atkPerMonster?: number } // gửi n lá trên cùng deck vào mộ (lá này +ATK cho mỗi quái)
  | { do: "discardChosen"; player: PlayerRef } // xem tay người đó, bạn chọn 1 lá để họ bỏ
  | { do: "control"; target: Target } // lấy quyền điều khiển đến hết lượt
  | { do: "reshuffle" } // mọi người bỏ hết bài trên tay rồi rút lại bằng số đó
  | { do: "negateActivation" } // vô hiệu lá vừa kích hoạt và phá hủy nó
  | { do: "shield" } // lượt này bạn không nhận sát thương chiến đấu
  | { do: "noNormalSummon" } // lượt này bạn không thể Triệu hồi Thường
  | { do: "upkeep"; lp: number } // trả LP hoặc phá hủy lá này
  | { do: "zeroAtk"; target: Target; until: Duration } // ATK thành 0
  | { do: "ifWasMine"; actions: Action[] }; // nếu lá vừa chọn là của bạn

export type SummonFrom = "hand" | "gy" | "deck" | "handOrGy" | "gyOrDeck" | "anyGy" | "this";

export type Trigger =
  // Quái tự kích hoạt
  /** gồm cả Triệu hồi Hiến tế; tributeAttr: phải hiến tế ít nhất 1 quái thuộc tính này. */
  | { when: "normalSummon"; tributeAttr?: Attribute }
  | { when: "fusionSummon" } // Triệu hồi Dung Hợp (là 1 kiểu Triệu hồi Đặc biệt)
  | { when: "specialSummon" }
  | { when: "summon" } // Triệu hồi Thường hoặc Đặc biệt
  | { when: "flip" }
  | { when: "destroyed" }
  | { when: "destroyedByBattle" }
  | { when: "destroysByBattle" }
  | { when: "battleDamage" } // lá này gây sát thương chiến đấu cho 1 đối thủ
  | { when: "attacks" }
  | { when: "attacked" }
  | { when: "allyAttacked" } // quái khác của bạn bị tấn công
  | { when: "standby" }
  | { when: "ignition" } // trong Main Phase của bạn
  // Spell/Trap
  | { when: "activate" } // không cần điều kiện
  | { when: "oppAttack"; by?: "opposite" } // quái của đối thủ tuyên bố tấn công bạn
  | { when: "oppNormalSummon"; minAtk?: number }
  | { when: "oppSpecialSummon" }
  | { when: "oppSummon" } // Triệu hồi Thường hoặc Đặc biệt
  | { when: "allyDestroyedByBattle" } // 1 quái của bạn bị phá hủy trong chiến đấu
  | { when: "discarded" } // lá này bị bỏ từ tay vào mộ (do hiệu ứng hoặc chi phí)
  /** Quái trên tay: tự Triệu hồi Đặc biệt (không dùng chain). */
  | { when: "handSummon"; lowerLp?: boolean; control?: MonsterFilter }
  /** Khi 1 lá Spell/Trap được kích hoạt (Trap Phản đòn). */
  | { when: "cardActivated"; type: "spell" | "trap"; byOpp?: boolean; battleOnly?: boolean };

export type Cost = { payLp: number } | { discard: number } | { tribute: number };

export type Effect =
  | { kind: "trigger"; trigger: Trigger; oncePerTurn?: boolean; cost?: Cost; actions: Action[] }
  /** Luôn có tác dụng. target "this" = chính lá này. */
  | { kind: "static"; target: Target; atk?: number; def?: number; ability?: Ability }
  /** Luật luôn có tác dụng khi lá này ngửa trên sân. */
  | { kind: "passive"; rule: "burnOppToGy" | "burnOppSummon" | "attackLock"; n: number };

interface CardBase {
  id: string;
  name: { vi: string; en: string };
  effects: Effect[];
  /** Chữ in trên bài viết tay (mỗi phần tử 1 dòng), dùng thay chữ sinh tự động. */
  text?: { vi: string[]; en: string[] };
}

export interface MonsterCard extends CardBase {
  type: "monster";
  game: Game;
  attribute: Attribute;
  level: number;
  atk: number;
  def: number;
}

export type FusionMaterial = { name: string } | { filter: MonsterFilter };

export interface FusionCard extends CardBase {
  type: "fusion";
  game: Game;
  attribute: Attribute;
  level: number;
  atk: number;
  def: number;
  /** Tên nhân vật gốc (lá quái trong Main Deck). */
  base: string;
  materials: FusionMaterial[];
}

export interface SpellCard extends CardBase {
  type: "spell";
  subtype: "normal" | "quickplay" | "equip" | "continuous";
  /** Chỉ dùng cho Equip: loại quái được trang bị. */
  equipFilter?: MonsterFilter;
}

export interface TrapCard extends CardBase {
  type: "trap";
  subtype: "normal" | "continuous" | "counter";
}

export type Card = MonsterCard | FusionCard | SpellCard | TrapCard;
