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
}

export type Target =
  | { kind: "this" }
  | { kind: "monster"; side: Side; count: number | "all"; filter?: MonsterFilter }
  | { kind: "spellTrap"; side: Side; count: number | "all"; faceDown?: boolean }
  | { kind: "card"; side: Side; count: number }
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
  | { type: "trap" };

export type Ability =
  | "piercing" // gây sát thương xuyên thủ
  | "doubleAttack" // tấn công 2 lần mỗi Battle Phase
  | "directAttack" // được tấn công trực tiếp
  | "battleIndestructible" // không bị phá hủy trong chiến đấu
  | "battleIndestructibleOnce" // mỗi lượt 1 lần, không bị phá hủy trong chiến đấu
  | "stImmune" // không bị phá hủy bởi Spell/Trap
  | "cannotAttackDirect"
  | "cannotAttack";

export type Duration = "turn" | "field";

export type Action =
  | { do: "draw"; n: number }
  | { do: "discard"; n: number } // bạn bỏ n lá trên tay (tự chọn)
  | { do: "search"; what: CardQuery } // từ deck lên tay
  | { do: "recover"; what: CardQuery } // từ mộ của bạn về tay
  | { do: "discardRandom"; player: PlayerRef }
  | { do: "damage"; n: number; player: PlayerRef }
  | { do: "heal"; n: number }
  | { do: "destroy"; target: Target }
  | { do: "bounce"; target: Target } // về tay chủ nó
  | { do: "banish"; target: Target }
  | { do: "stat"; target: Target; atk?: number; def?: number; until: Duration }
  | { do: "position"; target: Target; to: "atk" | "def" | "switch" }
  | { do: "specialSummon"; from: "hand" | "gy" | "deck" | "handOrGy"; filter?: MonsterFilter; position?: "atk" | "def" }
  | { do: "token"; name: string; attribute: Attribute; level: number; atk: number; def: number; count: number; position: "atk" | "def" }
  /** banishGy: có thể trục xuất nguyên liệu từ mộ của bạn thay vì dùng từ tay/sân. */
  | { do: "fusion"; from: ("hand" | "field" | "deck")[]; game?: Game; banishGy?: boolean }
  | { do: "burnIfMonster" } // nếu lá vừa phá hủy là quái ngửa: gây sát thương bằng ATK của nó cho chủ nó
  | { do: "negateAttack" }
  | { do: "redirect" } // đổi mục tiêu tấn công sang lá này
  | { do: "grant"; target: Target; ability: Ability }; // đến hết lượt

export type Trigger =
  // Quái tự kích hoạt
  | { when: "normalSummon" } // gồm cả Triệu hồi Hiến tế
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
  | { when: "allyDestroyedByBattle" }; // 1 quái của bạn bị phá hủy trong chiến đấu

export type Cost = { payLp: number } | { discard: number } | { tribute: number };

export type Effect =
  | { kind: "trigger"; trigger: Trigger; oncePerTurn?: boolean; cost?: Cost; actions: Action[] }
  /** Luôn có tác dụng. target "this" = chính lá này. */
  | { kind: "static"; target: Target; atk?: number; def?: number; ability?: Ability };

interface CardBase {
  id: string;
  name: { vi: string; en: string };
  effects: Effect[];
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
  subtype: "normal" | "continuous";
}

export type Card = MonsterCard | FusionCard | SpellCard | TrapCard;
