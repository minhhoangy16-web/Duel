// Xuất danh sách lá bài ra file JSON và Markdown (tiếng Việt + tiếng Anh).
// Chạy: npm run cards:export -w server
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ATTRIBUTE_NAMES, CUBE, GAME_NAMES, cardText, type Card, type Lang } from "@duel/shared";

const out = join(dirname(fileURLToPath(import.meta.url)), "../../docs/cards");
mkdirSync(out, { recursive: true });

const json = CUBE.map((c) => ({ ...c, text: { vi: cardText(c, "vi"), en: cardText(c, "en") } }));
writeFileSync(join(out, "cards.json"), JSON.stringify(json, null, 2) + "\n");

const esc = (s: string) => s.replace(/\|/g, "\\|");
const SUB: Record<string, Record<Lang, string>> = {
  normal: { vi: "", en: "" },
  quickplay: { vi: "Quick-Play ", en: "Quick-Play " },
  equip: { vi: "Equip ", en: "Equip " },
  continuous: { vi: "Continuous ", en: "Continuous " },
};

/** Nối các dòng chữ trên bài thành 1 ô bảng; dòng nào thiếu dấu chấm thì thêm vào. */
const lines = (c: Card, lang: Lang) => cardText(c, lang).map((l) => (/[.)]$/.test(l) ? l : `${l}.`)).join(" ");

function table(cards: Card[], lang: Lang): string {
  const vi = lang === "vi";
  if (cards[0].type === "monster" || cards[0].type === "fusion") {
    const head = vi ? "| Tên | Thuộc tính | Lv | ATK / DEF | Hiệu ứng |" : "| Name | Attribute | Lv | ATK / DEF | Effect |";
    const rows = cards.map((c) => {
      if (c.type !== "monster" && c.type !== "fusion") throw new Error("mixed");
      return `| ${esc(c.name[lang])} | ${ATTRIBUTE_NAMES[c.attribute][lang]} | ${c.level} | ${c.atk} / ${c.def} | ${esc(lines(c, lang))} |`;
    });
    return [head, "| --- | --- | --- | --- | --- |", ...rows].join("\n");
  }
  const head = vi ? "| Tên | Loại | Hiệu ứng |" : "| Name | Type | Effect |";
  const rows = cards.map((c) => {
    const sub = c.type === "spell" || c.type === "trap" ? SUB[c.subtype][lang] : "";
    const kind = `${sub}${c.type === "spell" ? "Spell" : "Trap"}`;
    return `| ${esc(c.name[lang])} | ${kind} | ${esc(lines(c, lang))} |`;
  });
  return [head, "| --- | --- | --- |", ...rows].join("\n");
}

for (const lang of ["vi", "en"] as const) {
  const vi = lang === "vi";
  const parts: string[] = [];
  const games = ["genshin", "hsr", "hi3", "zzz"] as const;
  for (const g of games) {
    const list = CUBE.filter((c) => c.type === "monster" && c.game === g);
    parts.push(`## ${vi ? "Quái" : "Monsters"} ${GAME_NAMES[g]} (${list.length})\n\n${table(list, lang)}`);
  }
  const fus = CUBE.filter((c) => c.type === "fusion");
  parts.push(`## ${vi ? "Quái Fusion (Extra Deck)" : "Fusion Monsters (Extra Deck)"} (${fus.length})\n\n${table(fus, lang)}`);
  const spells = CUBE.filter((c) => c.type === "spell");
  parts.push(`## Spell (${spells.length})\n\n${table(spells, lang)}`);
  const traps = CUBE.filter((c) => c.type === "trap");
  parts.push(`## Trap (${traps.length})\n\n${table(traps, lang)}`);
  const title = vi ? `# Cube ${CUBE.length} lá` : `# ${CUBE.length}-card cube`;
  writeFileSync(join(out, `cards.${lang}.md`), `${title}\n\n${parts.join("\n\n")}\n`);
}
console.log(`Đã xuất ${CUBE.length} lá vào ${out}`);
