// Hiển thị lá bài: ô bài đầy đủ (khi chọn) và dòng bài gọn (trong danh sách).
import { ATTRIBUTE_NAMES, CARD_BY_ID, GAME_NAMES, cardText, slug, type Card } from "@duel/shared";
import { t, type Lang } from "./i18n.ts";

/** Đổi số này khi thay ảnh lá bài, để trình duyệt tải ảnh mới thay vì dùng ảnh cũ đã lưu. */
const ART_VERSION = 2;

/** Ảnh nguyên lá bài (600×800, có khung và chữ tiếng Anh). */
export const cardImage = (id: string) => `/cards/full/${id}.webp?v=${ART_VERSION}`;
/** Ảnh minh họa đã cắt khỏi khung, dùng cho lá nhỏ trên bàn và trong lúc draft. */
export const cardArt = (id: string) => `/cards/art/${id}.webp?v=${ART_VERSION}`;

/** Ảnh mặt sau lá bài (lá úp). Thay file client/public/cards/back.webp rồi tăng ART_VERSION. */
export const cardBack = `/cards/back.webp?v=${ART_VERSION}`;

/** Các Token đã có ảnh (tên file = tên Token viết thường, nối bằng dấu "-"). */
const TOKEN_ART = new Set(["bangboo-token", "guard-boar-token", "lightning-lord-token", "oz-token", "solar-isotoma-token"]);

/** Mã ảnh của 1 lá trên bàn: lá thường dùng mã lá, Token dùng tên Token (nếu đã có ảnh). */
export function artId(cardId?: string | null, token?: { name: string } | null): string | undefined {
  if (cardId && CARD_BY_ID.has(cardId)) return cardId;
  if (token) {
    const id = slug(token.name);
    if (TOKEN_ART.has(id)) return id;
  }
  return undefined;
}

const TYPE_ORDER: Record<Card["type"], number> = { monster: 0, fusion: 1, spell: 2, trap: 3 };

/** Sắp xếp: quái (cấp cao trước), Fusion, Spell, Trap; cùng loại thì theo tên. */
export function sortCards(ids: readonly string[], lang: Lang): string[] {
  return [...ids].sort((a, b) => {
    const x = CARD_BY_ID.get(a)!;
    const y = CARD_BY_ID.get(b)!;
    if (x.type !== y.type) return TYPE_ORDER[x.type] - TYPE_ORDER[y.type];
    const lx = "level" in x ? x.level : 0;
    const ly = "level" in y ? y.level : 0;
    if (lx !== ly) return ly - lx;
    return x.name[lang].localeCompare(y.name[lang]);
  });
}

export function typeLine(card: Card, lang: Lang): string {
  if (card.type === "monster" || card.type === "fusion") {
    const kind = card.type === "fusion" ? ` · ${t(lang, "fusion")}` : "";
    return `${GAME_NAMES[card.game]} · ${ATTRIBUTE_NAMES[card.attribute][lang]}${kind}`;
  }
  return `${t(lang, card.type)} · ${t(lang, `sub_${card.subtype}`)}`;
}

export function CardTile({
  id,
  lang,
  selected,
  onZoom,
  onClick,
}: {
  id: string;
  lang: Lang;
  selected?: boolean;
  onZoom: (id: string) => void;
  onClick?: () => void;
}) {
  const card = CARD_BY_ID.get(id);
  if (!card) return null;
  const isMonster = card.type === "monster" || card.type === "fusion";
  return (
    <div className="tile-wrap" onContextMenu={(event) => { event.preventDefault(); onZoom(id); }}>
      <button
        type="button"
        className={`tile ${card.type} ${selected ? "selected" : ""}`}
        onClick={onClick}
        aria-pressed={selected}
      >
        <span className="tile-head">
          <span className="tile-name">{card.name[lang]}</span>
          {isMonster && <span className="tile-level">★{card.level}</span>}
        </span>
        <img className="tile-art" src={cardArt(id)} alt="" loading="lazy" decoding="async" />
        <span className="tile-type">{typeLine(card, lang)}</span>
        <span className="tile-text">
          {cardText(card, lang).map((line, i) => (
            <span key={i}>{line}</span>
          ))}
        </span>
        {isMonster && (
          <span className="tile-stats">
            ATK {card.atk} / DEF {card.def}
          </span>
        )}
      </button>
      <button type="button" className="zoom-trigger ghost" aria-haspopup="dialog"
        aria-label={t(lang, "zoomCard").replace("{name}", card.name[lang])} onClick={() => onZoom(id)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="10" cy="10" r="6" /><path d="m15 15 6 6M7 10h6M10 7v6" />
        </svg>
      </button>
    </div>
  );
}

/** Lá bài dạng ảnh (nguyên lá) trong lưới: bấm để chọn, chuột phải để phóng to. */
export function CardPic({
  id,
  lang,
  onZoom,
  onClick,
  selected,
  dim,
  badge,
}: {
  id: string;
  lang: Lang;
  onZoom: (id: string) => void;
  onClick?: () => void;
  selected?: boolean;
  dim?: boolean;
  badge?: string;
}) {
  const card = CARD_BY_ID.get(id);
  if (!card) return null;
  const title = `${card.name[lang]}\n${typeLine(card, lang)}\n\n${cardText(card, lang).join("\n")}`;
  return (
    <button
      type="button"
      className={`pic ${card.type} ${selected ? "selected" : ""} ${dim ? "dim" : ""} ${onClick ? "" : "static"}`}
      title={title}
      aria-label={card.name[lang]}
      aria-pressed={selected}
      onClick={onClick ?? (() => onZoom(id))}
      onContextMenu={(event) => { event.preventDefault(); onZoom(id); }}
    >
      <img src={cardImage(id)} alt="" loading="lazy" decoding="async" width={600} height={800} />
      {badge && <span className="pic-badge">{badge}</span>}
    </button>
  );
}

/** Dòng bài gọn; di chuột vào để xem hiệu ứng. */
export function CardRow({ id, lang, onClick, action, onZoom }: { id: string; lang: Lang; onClick?: () => void; action?: string; onZoom: (id: string) => void }) {
  const card = CARD_BY_ID.get(id);
  if (!card) return null;
  const isMonster = card.type === "monster" || card.type === "fusion";
  const body = (
    <>
      <span className={`dot ${card.type}`} />
      <span className="row-name">{card.name[lang]}</span>
      <span className="row-meta">{isMonster ? `★${card.level} ${card.atk}/${card.def}` : `${t(lang, card.type)} · ${t(lang, `sub_${card.subtype}`)}`}</span>
      {action && <span className="row-action">{action}</span>}
    </>
  );
  const title = `${card.name[lang]}\n${typeLine(card, lang)}\n\n${cardText(card, lang).join("\n")}`;
  return (
    <li onContextMenu={(event) => { event.preventDefault(); onZoom(id); }}>
      {onClick ? (
        <button type="button" className="row" title={title} onClick={onClick}>
          {body}
        </button>
      ) : (
        <span className="row" title={title}>
          {body}
        </span>
      )}
    </li>
  );
}

/** Đếm số quái / Spell / Trap. */
export function countTypes(ids: readonly string[]): Record<Card["type"], number> {
  const out = { monster: 0, fusion: 0, spell: 0, trap: 0 };
  for (const id of ids) {
    const c = CARD_BY_ID.get(id);
    if (c) out[c.type]++;
  }
  return out;
}
