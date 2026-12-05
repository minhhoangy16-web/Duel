// Hiệu ứng hình trên bàn đấu (lấy ý tưởng từ Master Duel / YGOPro, tự vẽ bằng CSS, không dùng asset của Konami).
//
// Cách chạy: mỗi lần máy chủ gửi trạng thái mới, ta đọc các dòng nhật ký mới (n lớn hơn lần trước)
// rồi xếp các hiệu ứng nối đuôi nhau trên một lớp phủ (pointer-events: none) nên không cản việc bấm.
// Vị trí lá bài lấy từ thuộc tính data-uid trên trang; lá vừa rời sân thì dùng vị trí đã ghi ở lần trước.
// Mọi người trong phòng nhận cùng nhật ký nên cùng thấy một hiệu ứng (vd. xúc xắc ra số do máy chủ quyết).
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { DuelView, LogEntry, Phase } from "@duel/shared";
import { artId, cardBack, cardImage } from "../cards.tsx";
import { cardName, dt } from "./text.ts";
import type { Lang } from "../i18n.ts";

interface Snap {
  rect: DOMRect;
  img: string;
  name: string;
  def: boolean;
}

const PHASE_TITLE: Record<Phase, string> = {
  draw: "Draw Phase",
  standby: "Standby Phase",
  main1: "Main Phase 1",
  battle: "Battle Phase",
  main2: "Main Phase 2",
  end: "End Phase",
};

/** Lấy ảnh lá cho hiệu ứng: ảnh đầy đủ nếu có, không thì chuỗi rỗng (vẽ khung có tên). */
function imgOf(cardId?: string | null): string {
  const a = artId(cardId);
  return a ? cardImage(a) : "";
}

function center(r: DOMRect): { x: number; y: number } {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function el(cls: string, parent?: HTMLElement): HTMLDivElement {
  const d = document.createElement("div");
  d.className = cls;
  parent?.appendChild(d);
  return d;
}

/** Một lá "giả" để bay/vỡ trên lớp phủ. */
function ghostCard(img: string, name: string, w: number, h: number): HTMLDivElement {
  const g = el("fx-card");
  g.style.width = `${w}px`;
  g.style.height = `${h}px`;
  if (img) g.style.backgroundImage = `url("${img}")`;
  else {
    g.classList.add("is-plain");
    g.textContent = name;
  }
  return g;
}

let lottiePromise: Promise<{ lottie: typeof import("lottie-web/build/player/lottie_light").default; data: unknown }> | null = null;
/** Tải thư viện Lottie + file xúc xắc khi cần (không làm nặng lúc mở trang). */
function loadDice() {
  lottiePromise ??= Promise.all([import("lottie-web/build/player/lottie_light"), import("./anim/dice.json")]).then(([l, d]) => ({
    lottie: l.default,
    data: d.default,
  }));
  return lottiePromise;
}

/** Hiệu ứng có thể tắt (máy yếu). */
export function useFx({
  view,
  me,
  lang,
  enabled,
  rootRef,
  nameOf,
}: {
  view: DuelView;
  me: string;
  lang: Lang;
  enabled: boolean;
  rootRef: RefObject<HTMLDivElement | null>;
  nameOf: (id?: string) => string;
}) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const lastN = useRef<number | null>(null);
  const snap = useRef(new Map<string, Snap>());
  const prevView = useRef<DuelView | null>(null);
  const cursor = useRef(0);
  const timers = useRef(new Set<number>());
  const arrowKey = useRef("");
  const ctx = useRef({ me, lang, nameOf });
  ctx.current = { me, lang, nameOf };

  // Lớp phủ gắn vào body để không bị khung cắt.
  useLayoutEffect(() => {
    const layer = el("fx-layer");
    document.body.appendChild(layer);
    layerRef.current = layer;
    const ts = timers.current;
    if (enabled) void loadDice().catch(() => undefined);
    return () => {
      for (const t of ts) clearTimeout(t);
      ts.clear();
      layer.remove();
      layerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const layer = layerRef.current;
    const maxN = view.log.length ? view.log[view.log.length - 1].n : 0;
    const old = snap.current;
    const prev = prevView.current;
    const fresh = lastN.current == null ? [] : view.log.filter((e) => e.n > lastN.current!);
    lastN.current = Math.max(lastN.current ?? 0, maxN);
    prevView.current = view;
    if (!root || !layer) return;

    // Ghi lại vị trí mọi lá đang thấy (cho lần sau).
    const now = new Map<string, Snap>();
    for (const node of root.querySelectorAll<HTMLElement>("[data-uid]")) {
      now.set(node.dataset.uid!, {
        rect: node.getBoundingClientRect(),
        img: node.dataset.img ?? "",
        name: node.dataset.name ?? "",
        def: node.dataset.def === "1",
      });
    }
    snap.current = now;

    if (!enabled || document.hidden) {
      layer.querySelector(".fx-arrow.is-persist")?.remove();
      arrowKey.current = "";
      return;
    }

    const T = dt(ctx.current.lang);
    const { me } = ctx.current;
    const who = (id?: string) => ctx.current.nameOf(id);
    const q = (sel: string) => root.querySelector<HTMLElement>(sel);
    const uidEl = (uid?: string) => (uid ? q(`[data-uid="${CSS.escape(uid)}"]`) : null);
    const rectOf = (uid?: string): DOMRect | null => (uid ? (now.get(uid)?.rect ?? old.get(uid)?.rect ?? null) : null);
    const seatRect = (pid?: string) => (pid ? (q(`[data-seat="${CSS.escape(pid)}"]`)?.getBoundingClientRect() ?? null) : null);
    const boardRect = (q(".playmat-column") ?? root).getBoundingClientRect();
    const mid = center(boardRect);

    // Hàng đợi: mỗi hiệu ứng bắt đầu sau hiệu ứng trước một khoảng "gap".
    const t0 = performance.now();
    if (cursor.current < t0 || cursor.current - t0 > 5000) cursor.current = t0;
    // Đang chậm hơn trận (máy chơi nhanh) thì bỏ bớt hiệu ứng phụ để đuổi kịp.
    const behind = () => cursor.current - t0 > 2200;
    const at = (gap: number): number => {
      const start = cursor.current - t0;
      cursor.current += gap;
      return start;
    };
    const later = (ms: number, fn: () => void) => {
      const id = window.setTimeout(() => {
        timers.current.delete(id);
        fn();
      }, ms);
      timers.current.add(id);
    };
    const spawn = (node: HTMLElement, delay: number, life: number) => {
      layer.appendChild(node);
      later(delay + life, () => node.remove());
    };

    // --- Từng loại hiệu ứng ---

    const banner = (title: string, sub: string | null, tone = "", minor = false) => {
      if (minor && behind()) return;
      const d = at(minor ? 850 : 1050);
      const b = el(`fx-banner ${tone}`);
      b.style.top = `${mid.y}px`;
      b.style.left = `${mid.x}px`;
      b.style.width = `${boardRect.width}px`;
      el("fx-banner-bar", b);
      const txt = el("fx-banner-text", b);
      txt.textContent = title;
      if (sub) el("fx-banner-sub", b).textContent = sub;
      b.style.animationDelay = `${d}ms`;
      spawn(b, d, 1400);
    };

    const drawCards = (e: LogEntry) => {
      if (e.player !== me && behind()) return;
      const d = at(e.player === me ? 420 : 200);
      if (e.player === me && prev) {
        const before = new Set((prev.players.find((p) => p.id === me)?.hand ?? []).map((c) => c.uid));
        const deck = q(`[data-deck="${CSS.escape(me)}"]`)?.getBoundingClientRect();
        const fresh = (view.players.find((p) => p.id === me)?.hand ?? []).filter((c) => !before.has(c.uid));
        fresh.forEach((c, i) => {
          const node = uidEl(c.uid);
          if (!node || !deck) return;
          const r = node.getBoundingClientRect();
          const a = center(deck);
          const b = center(r);
          node.animate(
            [
              { transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(0.6) rotateY(90deg)`, opacity: 0.2 },
              { transform: `translate(${(a.x - b.x) * 0.3}px, ${(a.y - b.y) * 0.3 - 30}px) scale(1.1) rotateY(0deg)`, opacity: 1, offset: 0.6 },
              { transform: "none", opacity: 1 },
            ],
            { duration: 520, delay: d + i * 110, easing: "cubic-bezier(.2,.8,.3,1)", fill: "backwards" },
          );
        });
      } else {
        const s = seatRect(e.player);
        if (!s) return;
        const n = Math.min(e.value ?? 1, 4);
        for (let i = 0; i < n; i++) {
          const g = ghostCard(cardBack, "", 26, 38);
          g.classList.add("fx-draw-mini");
          g.style.left = `${s.right - 60}px`;
          g.style.top = `${s.top + 4}px`;
          g.style.animationDelay = `${d + i * 90}ms`;
          spawn(g, d + i * 90, 700);
        }
      }
    };

    const summonSlam = (uid?: string, setDown = false) => {
      const node = uidEl(uid);
      if (setDown && behind()) return;
      const d = at(setDown ? 260 : 380);
      if (!node) return;
      node.animate(
        setDown
          ? [
              { transform: "translateY(-26px) scale(1.15)", opacity: 0 },
              { transform: "none", opacity: 1 },
            ]
          : [
              { transform: "scale(1.9)", opacity: 0, filter: "brightness(2)" },
              { transform: "scale(0.94)", opacity: 1, filter: "brightness(1.6)", offset: 0.65 },
              { transform: "scale(1)", opacity: 1, filter: "none" },
            ],
        { duration: setDown ? 260 : 420, delay: d, easing: "cubic-bezier(.3,.7,.4,1)", fill: "backwards", composite: "add" },
      );
      if (setDown) return;
      const r = node.getBoundingClientRect();
      const ring = el("fx-ring");
      const c = center(r);
      const size = Math.max(r.width, r.height) * 1.2;
      Object.assign(ring.style, { left: `${c.x - size / 2}px`, top: `${c.y - size / 2}px`, width: `${size}px`, height: `${size}px`, animationDelay: `${d + 260}ms` });
      spawn(ring, d + 260, 600);
    };

    const activate = (e: LogEntry) => {
      // Lá thứ 2 trở đi của chuỗi: bảng chuỗi ở giữa sân đã hiện lá, chỉ cần làm lá trên sân sáng lên.
      const inChain = view.chain.length >= 2 && view.chain.some((l) => l.uid === e.uid);
      const d = at(inChain ? 300 : 950);
      const node = uidEl(e.uid);
      const from = rectOf(e.uid);
      if (node) {
        node.animate(
          [
            { transform: "none", filter: "none" },
            { transform: "translateY(-10px) scale(1.18)", filter: "brightness(1.5) drop-shadow(0 0 10px #ffe58a)", offset: 0.3 },
            { transform: "translateY(-10px) scale(1.18)", filter: "brightness(1.3) drop-shadow(0 0 8px #ffe58a)", offset: 0.75 },
            { transform: "none", filter: "none" },
          ],
          { duration: 1000, delay: d, easing: "ease-out", composite: "add" },
        );
      }
      if (inChain) return;
      const h = Math.min(250, boardRect.height * 0.5);
      const w = h * (59 / 86);
      const wrap = el("fx-float");
      const g = ghostCard(imgOf(e.cardId), cardName(e.cardId, ctx.current.lang), w, h);
      wrap.appendChild(g);
      el("fx-float-cap", wrap).textContent = `${who(e.player)} · ${cardName(e.cardId, ctx.current.lang)}`;
      wrap.style.left = `${mid.x - w / 2}px`;
      wrap.style.top = `${mid.y - h / 2}px`;
      const f = from ? center(from) : mid;
      const sc = from ? Math.max(0.2, from.height / h) : 0.4;
      wrap.animate(
        [
          { transform: `translate(${f.x - mid.x}px, ${f.y - mid.y}px) scale(${sc})`, opacity: 0 },
          { transform: "none", opacity: 1, offset: 0.25 },
          { transform: "scale(1.03)", opacity: 1, offset: 0.8 },
          { transform: "scale(1.08)", opacity: 0 },
        ],
        { duration: 1150, delay: d, easing: "cubic-bezier(.2,.8,.3,1)", fill: "both" },
      );
      spawn(wrap, d, 1150);
    };

    const fusion = (e: LogEntry) => {
      const d = at(1900);
      const node = uidEl(e.uid);
      const target = node?.getBoundingClientRect() ?? null;
      if (node) node.animate([{ opacity: 0 }, { opacity: 0 }], { duration: d + 1650 });
      const box = el("fx-fusion");
      Object.assign(box.style, { left: `${boardRect.left}px`, top: `${boardRect.top}px`, width: `${boardRect.width}px`, height: `${boardRect.height}px`, animationDelay: `${d}ms` });
      el("fx-fusion-swirl", box).style.animationDelay = `${d}ms`;
      el("fx-fusion-bar is-top", box).style.animationDelay = `${d}ms`;
      el("fx-fusion-bar is-bottom", box).style.animationDelay = `${d}ms`;
      const title = el("fx-fusion-title", box);
      title.textContent = T.fxFusion;
      title.style.animationDelay = `${d}ms`;
      spawn(box, d, 1900);
      const h = Math.min(300, boardRect.height * 0.62);
      const w = h * (59 / 86);
      const g = ghostCard(imgOf(e.cardId), cardName(e.cardId, ctx.current.lang), w, h);
      g.classList.add("fx-fusion-card");
      g.style.left = `${mid.x - w / 2}px`;
      g.style.top = `${mid.y - h / 2}px`;
      const tc = target ? center(target) : mid;
      const ts = target ? target.height / h : 0.3;
      g.animate(
        [
          { transform: "scale(0.2) rotateY(540deg)", opacity: 0 },
          { transform: "scale(1.05) rotateY(0deg)", opacity: 1, offset: 0.35 },
          { transform: "scale(1)", opacity: 1, offset: 0.75 },
          { transform: `translate(${tc.x - mid.x}px, ${tc.y - mid.y}px) scale(${ts})`, opacity: 1 },
        ],
        { duration: 1700, delay: d, easing: "cubic-bezier(.25,.8,.3,1)", fill: "both" },
      );
      spawn(g, d, 1700);
    };

    const destroyCard = (e: LogEntry, group: number) => {
      // Các lá bị phá cùng lúc thì vỡ cùng lúc.
      const d = at(group === 0 ? 650 : 60);
      const s = e.uid ? (old.get(e.uid) ?? now.get(e.uid)) : undefined;
      const r = s?.rect;
      if (!r || r.width === 0) return;
      const img = s.img === "back" ? imgOf(e.cardId) || cardBack : s.img || imgOf(e.cardId);
      let w = r.width;
      let h = r.height;
      if (s.def) [w, h] = [h, w];
      const c = center(r);
      const box = el("fx-shatter");
      Object.assign(box.style, { left: `${c.x - w / 2}px`, top: `${c.y - h / 2}px`, width: `${w}px`, height: `${h}px` });
      if (s.def) box.style.transform = "rotate(90deg)";
      // Mảnh vỡ: tam giác quanh tâm lá (điểm cạnh hơi lệch cho tự nhiên).
      const pts: [number, number][] = [
        [0, 0], [38, 0], [70, 0], [100, 0], [100, 30], [100, 65], [100, 100], [62, 100], [30, 100], [0, 100], [0, 68], [0, 34],
      ];
      const cx = 48 + Math.random() * 6;
      const cy = 46 + Math.random() * 8;
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[(i + 1) % pts.length];
        const shard = el("fx-shard", box);
        if (img) shard.style.backgroundImage = `url("${img}")`;
        else shard.classList.add("is-plain");
        shard.style.clipPath = `polygon(${cx}% ${cy}%, ${ax}% ${ay}%, ${bx}% ${by}%)`;
        const mx = (ax + bx + cx) / 3 - 50;
        const my = (ay + by + cy) / 3 - 50;
        const len = Math.hypot(mx, my) || 1;
        const dist = 40 + Math.random() * 50;
        const dx = (mx / len) * dist;
        const dy = (my / len) * dist + 20;
        const rot = (Math.random() - 0.5) * 140;
        shard.animate(
          [
            { transform: "none", opacity: 1, filter: "brightness(1)" },
            { transform: "none", opacity: 1, filter: "brightness(2.2)", offset: 0.2 },
            { transform: `translate(${dx}px, ${dy}px) rotate(${rot}deg) scale(0.7)`, opacity: 0, filter: "brightness(1)" },
          ],
          { duration: 780, delay: d, easing: "cubic-bezier(.2,.6,.4,1)", fill: "both" },
        );
      }
      const streak = el("fx-streak", box);
      streak.style.animationDelay = `${d}ms`;
      spawn(box, d, 820);
      // Một đốm sáng bay về Mộ của chủ lá.
      const gy = q(`[data-gy="${CSS.escape(e.player ?? "")}"]`)?.getBoundingClientRect();
      if (gy) {
        const orb = el("fx-orb");
        const g = center(gy);
        Object.assign(orb.style, { left: `${c.x - 9}px`, top: `${c.y - 9}px` });
        orb.animate(
          [
            { transform: "scale(0.4)", opacity: 0 },
            { transform: "scale(1.3)", opacity: 1, offset: 0.25 },
            { transform: `translate(${g.x - c.x}px, ${g.y - c.y}px) scale(0.6)`, opacity: 0.9 },
          ],
          { duration: 520, delay: d + 300, easing: "cubic-bezier(.5,0,.6,1)", fill: "both" },
        );
        spawn(orb, d + 300, 540);
        const gyNode = q(`[data-gy="${CSS.escape(e.player ?? "")}"]`);
        gyNode?.animate([{ boxShadow: "0 0 0 0 rgba(125,211,252,0)" }, { boxShadow: "0 0 18px 4px rgba(125,211,252,.8)" }, { boxShadow: "0 0 0 0 rgba(125,211,252,0)" }], {
          duration: 500,
          delay: d + 780,
        });
      }
    };

    const toGy = (e: LogEntry) => {
      const d = at(260);
      const s = e.uid ? old.get(e.uid) : undefined;
      const gy = q(`[data-gy="${CSS.escape(e.player ?? "")}"]`)?.getBoundingClientRect();
      if (!s || !gy) return;
      const r = s.rect;
      const g = ghostCard(s.img === "back" ? cardBack : s.img, s.name, r.width, r.height);
      Object.assign(g.style, { left: `${r.left}px`, top: `${r.top}px` });
      const a = center(r);
      const b = center(gy);
      g.animate(
        [
          { transform: "none", opacity: 1 },
          { transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(0.4)`, opacity: 0.2 },
        ],
        { duration: 480, delay: d, easing: "ease-in", fill: "both" },
      );
      spawn(g, d, 480);
    };

    /** Mũi tên cong từ quái tấn công tới mục tiêu. */
    const arrowPath = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const bend = Math.min(140, len * 0.35);
      // Cong về phía trên màn hình.
      let nx = -dy / len;
      let ny = dx / len;
      if (ny > 0) [nx, ny] = [-nx, -ny];
      return `M ${a.x} ${a.y} Q ${mx + nx * bend} ${my + ny * bend} ${b.x} ${b.y}`;
    };
    const attackEnds = (attacker?: string, target?: string | null, player?: string) => {
      const ar = rectOf(attacker);
      let tr: DOMRect | null = target ? rectOf(target) : null;
      if (!tr && player) tr = player === me ? (q(".player-hud")?.getBoundingClientRect() ?? null) : seatRect(player);
      if (!ar || !tr) return null;
      const a = center(ar);
      const b = center(tr);
      if (!target && player && player !== me) b.y = tr.top + 30;
      return { a, b };
    };
    const drawArrow = (a: { x: number; y: number }, b: { x: number; y: number }, delay: number, persist: boolean) => {
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("class", `fx-arrow ${persist ? "is-persist" : ""}`);
      svg.setAttribute("width", String(window.innerWidth));
      svg.setAttribute("height", String(window.innerHeight));
      const id = `ah${Math.random().toString(36).slice(2, 8)}`;
      svg.innerHTML = `<defs><linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"><stop offset="0" stop-color="#fbbf24" stop-opacity=".2"/><stop offset=".6" stop-color="#f97316"/><stop offset="1" stop-color="#ef4444"/></linearGradient><marker id="${id}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 L3,5 z" fill="#ef4444"/></marker></defs>`;
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", arrowPath(a, b));
      path.setAttribute("stroke", `url(#${id}g)`);
      path.setAttribute("marker-end", `url(#${id})`);
      svg.appendChild(path);
      layer.appendChild(svg);
      const len = path.getTotalLength();
      path.style.strokeDasharray = `${len}`;
      path.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 380, delay, easing: "ease-out", fill: "both" });
      return svg;
    };
    const attack = (e: LogEntry) => {
      const d = at(760);
      const ends = attackEnds(e.uid, e.tuid, e.key === "attackDirect" ? e.target : undefined);
      const node = uidEl(e.uid);
      if (ends && node) {
        const dx = (ends.b.x - ends.a.x) * 0.12;
        const dy = (ends.b.y - ends.a.y) * 0.12;
        node.animate(
          [{ transform: "none" }, { transform: `translate(${-dx * 0.4}px, ${-dy * 0.4}px)`, offset: 0.35 }, { transform: `translate(${dx}px, ${dy}px)`, offset: 0.6 }, { transform: "none" }],
          { duration: 600, delay: d + 300, easing: "ease-in-out", composite: "add" },
        );
      }
      const live = view.attack && view.attack.attacker === e.uid;
      if (!ends || live) return; // mũi tên còn đang đánh thì vẽ ở dưới (giữ tới khi xong đòn)
      const svg = drawArrow(ends.a, ends.b, d, false);
      svg.animate([{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: 1000, delay: d, fill: "both" });
      later(d + 1000, () => svg.remove());
    };

    const lpChange = (e: LogEntry) => {
      const d = at(e.key === "damage" ? 520 : 380);
      const target = q(`[data-lp="${CSS.escape(e.player ?? "")}"]`);
      if (!target) return;
      const r = target.getBoundingClientRect();
      const n = el(`fx-lp ${e.key === "damage" ? "is-dmg" : "is-heal"}`);
      n.textContent = `${e.key === "damage" ? "−" : "+"}${e.value ?? 0}`;
      Object.assign(n.style, { left: `${r.left + r.width / 2}px`, top: `${r.top}px`, animationDelay: `${d}ms` });
      spawn(n, d, 1300);
      if (e.key === "damage") {
        const seat = q(`[data-seat="${CSS.escape(e.player ?? "")}"]`) ?? target;
        seat.animate(
          [
            { transform: "none" },
            { transform: "translateX(-6px)" },
            { transform: "translateX(5px)" },
            { transform: "translateX(-3px)" },
            { transform: "none" },
          ],
          { duration: 360, delay: d, composite: "add" },
        );
        target.animate([{ color: "#ff4d4d", textShadow: "0 0 12px #ff4d4d" }, { color: "", textShadow: "" }], { duration: 900, delay: d });
      }
    };

    const dice = (e: LogEntry) => {
      const d = at(2700);
      const coin = e.key === "coin";
      const box = el("fx-dice");
      Object.assign(box.style, { left: `${mid.x}px`, top: `${mid.y}px`, animationDelay: `${d}ms` });
      el("fx-dice-cap", box).textContent = `${who(e.player)} ${coin ? T.fxCoin : T.fxDice}`;
      const stage = el("fx-dice-stage", box);
      const result = el("fx-dice-result", box);
      if (coin) {
        const c = el(`fx-coin ${e.value === 1 ? "is-heads" : "is-tails"}`, stage);
        c.style.animationDelay = `${d}ms`;
        result.textContent = e.value === 1 ? T.heads : T.tails;
      } else {
        result.textContent = String(e.value ?? "?");
      }
      result.style.animationDelay = `${d + 1500}ms`;
      spawn(box, d, 2750);
      if (coin) return;
      // Xúc xắc Lottie quay ~1.4 giây, rồi hiện mặt đúng số máy chủ đã tung.
      const face = el("fx-die-face", stage);
      face.dataset.v = String(e.value ?? 1);
      for (let i = 0; i < 9; i++) el("pip", face);
      face.style.animationDelay = `${d + 1450}ms`;
      later(d, () => {
        loadDice()
          .then(({ lottie, data }) => {
            if (!box.isConnected) return;
            const holder = el("fx-dice-lottie", stage);
            const anim = lottie.loadAnimation({ container: holder, renderer: "svg", loop: false, autoplay: false, animationData: data });
            anim.setSpeed(1.25);
            anim.playSegments([0, 104], true);
            later(1450, () => {
              holder.classList.add("is-out");
              later(250, () => anim.destroy());
            });
          })
          .catch(() => undefined);
      });
    };

    // --- Đọc nhật ký mới ---
    let destroyGroup = 0;
    const turnInBatch = fresh.some((e) => e.key === "turn");
    if (prev && !turnInBatch && prev.phase !== view.phase) banner(PHASE_TITLE[view.phase], null, "", true);
    for (const e of fresh) {
      if (e.key !== "destroy") destroyGroup = 0;
      switch (e.key) {
        case "turn":
          banner(`${T.fxTurn} ${who(e.player)}`, `${T.turnNo} ${e.value}`.toUpperCase(), e.player === me ? "is-mine" : "");
          break;
        case "draw":
          drawCards(e);
          break;
        case "summon":
        case "specialSummon":
        case "flipSummon":
          summonSlam(e.uid);
          break;
        case "setMonster":
        case "setST":
          summonSlam(e.uid, true);
          break;
        case "activate":
        case "trigger":
          activate(e);
          break;
        case "fusion":
          fusion(e);
          break;
        case "destroy":
          destroyCard(e, destroyGroup++);
          break;
        case "tribute":
          toGy(e);
          break;
        case "attack":
        case "attackDirect":
          attack(e);
          break;
        case "damage":
        case "heal":
          lpChange(e);
          break;
        case "roll":
        case "coin":
          dice(e);
          break;
        case "eliminated":
          banner(`${who(e.player)}`, T.fxElim, "is-ko");
          break;
      }
    }

    // Mũi tên của đòn đang diễn ra (giữ tới khi đòn xong).
    const atk = view.attack;
    const key = atk ? `${atk.attacker}>${atk.target ?? atk.player}` : "";
    if (key !== arrowKey.current || (atk && !layer.querySelector(".fx-arrow.is-persist"))) {
      layer.querySelector(".fx-arrow.is-persist")?.remove();
      arrowKey.current = key;
      if (atk) {
        const ends = attackEnds(atk.attacker, atk.target, atk.player);
        const fromLog = fresh.some((e) => (e.key === "attack" || e.key === "attackDirect") && e.uid === atk.attacker);
        if (ends) drawArrow(ends.a, ends.b, fromLog ? Math.max(0, cursor.current - t0 - 760) : 0, true);
      }
    }
  }, [view, enabled, rootRef]);
}
