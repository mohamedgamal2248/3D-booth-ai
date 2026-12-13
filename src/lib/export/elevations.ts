import type { BoothElement, BoothSpec } from "../schema";
import { footprintCorners } from "./drawings";

/* ------------------------------------------------------------------ */
/*  رسومات الواجهات (Elevations): إسقاط عمودي للبوث من 4 جهات          */
/*  بالمقاسات، للمنفّذ وورشة التصنيع                                     */
/* ------------------------------------------------------------------ */

export type ElevationSide = "front" | "back" | "left" | "right";

export const ELEVATION_LABELS: Record<ElevationSide, { ar: string; en: string }> = {
  front: { ar: "الواجهة الأمامية (من الممر)", en: "Front elevation (from aisle)" },
  back: { ar: "الواجهة الخلفية", en: "Back elevation" },
  left: { ar: "الواجهة اليسرى", en: "Left elevation" },
  right: { ar: "الواجهة اليمنى", en: "Right elevation" },
};

interface Proj {
  e: BoothElement;
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  /** قرب العنصر من المشاهد (للرسم من البعيد للقريب) */
  near: number;
}

/**
 * u = المحور الأفقي كما يراه المشاهد (من الشمال لليمين)، near = القرب منه.
 * front: المشاهد في +Z ويبص لـ -Z ← u = x
 * back:  المشاهد في -Z ← u = -x
 * left:  المشاهد في -X ويبص لـ +X ← u = z
 * right: المشاهد في +X ← u = -z
 */
function axes(side: ElevationSide) {
  switch (side) {
    case "front":
      return { u: (x: number, _z: number) => x, n: (_x: number, z: number) => z };
    case "back":
      return { u: (x: number, _z: number) => -x, n: (_x: number, z: number) => -z };
    case "left":
      return { u: (_x: number, z: number) => z, n: (x: number, _z: number) => -x };
    case "right":
      return { u: (_x: number, z: number) => -z, n: (x: number, _z: number) => x };
  }
}

export function projectElements(spec: BoothSpec, side: ElevationSide): { items: Proj[]; span: number } {
  const { u, n } = axes(side);
  const { width: W, depth: D } = spec.footprint;
  const items: Proj[] = [];
  for (const e of spec.elements) {
    if (e.type === "platform") {
      // الأرضية المرفوعة بتظهر كشريط تحت
      const span = side === "front" || side === "back" ? W : D;
      items.push({ e, u0: -span / 2, u1: span / 2, y0: 0, y1: e.height, near: -99 });
      continue;
    }
    const pts =
      e.shape === "cylinder" || e.shape === "ring"
        ? ([
            [e.x - e.width / 2, e.z - e.width / 2],
            [e.x + e.width / 2, e.z + e.width / 2],
          ] as [number, number][])
        : footprintCorners(e);
    const us = pts.map(([x, z]) => u(x, z));
    const ns = pts.map(([x, z]) => n(x, z));
    items.push({ e, u0: Math.min(...us), u1: Math.max(...us), y0: e.y, y1: e.y + e.height, near: Math.max(...ns) });
  }
  // البعيد الأول، والعناصر المعلقة/الإضاءة في الآخر
  items.sort((a, b) => a.near - b.near);
  return { items, span: side === "front" || side === "back" ? W : D };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const mmTxt = (m: number) => `${Math.round(m * 1000)}`;

function fillFor(e: BoothElement) {
  if (e.type === "screen") return "#1b1b1b";
  if (e.type === "spotlight") return "#444";
  if (e.type === "plant") return "#9fb59a";
  if (e.material === "glass") return "#dfe9ee";
  return e.color;
}

/** رسم واجهة واحدة SVG (الوحدة الداخلية: سم، المقياس مكتوب على الرسم) */
export function elevationSvg(spec: BoothSpec, side: ElevationSide, opts: { lang?: "ar" | "en"; compact?: boolean } = {}): string {
  const lang = opts.lang ?? "ar";
  const { items, span } = projectElements(spec, side);
  const H = spec.footprint.maxHeight;
  const s = 100; // px لكل متر
  const padX = 110;
  const padTop = 90;
  const padBot = 120;
  const VW = span * s + padX * 2;
  const VH = H * s + padTop + padBot;
  const X = (u: number) => padX + (u + span / 2) * s;
  const Y = (y: number) => padTop + (H - y) * s;

  let g = "";
  // خط أقصى ارتفاع
  g += `<line x1="${X(-span / 2) - 30}" y1="${Y(H)}" x2="${X(span / 2) + 30}" y2="${Y(H)}" stroke="#c00" stroke-width="1.2" stroke-dasharray="10 6"/>`;
  g += `<text x="${X(span / 2) + 34}" y="${Y(H) - 6}" font-size="12" fill="#c00" text-anchor="start">${lang === "ar" ? "أقصى ارتفاع" : "Max height"} ${mmTxt(H)}</text>`;

  const labels: { x: number; y: number; text: string }[] = [];
  for (const p of items) {
    const { e } = p;
    const x0 = X(p.u0),
      x1 = X(p.u1),
      y0 = Y(p.y1),
      y1 = Y(p.y0);
    const w = Math.max(1, x1 - x0),
      h = Math.max(1, y1 - y0);
    if (e.type === "hanging_sign") {
      g += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${e.color}" fill-opacity="0.9" stroke="#111" stroke-width="1"/>`;
      // كابلات التعليق
      g += `<line x1="${x0 + w * 0.2}" y1="${Y(H)}" x2="${x0 + w * 0.2}" y2="${y0}" stroke="#777" stroke-width="0.8"/><line x1="${x1 - w * 0.2}" y1="${Y(H)}" x2="${x1 - w * 0.2}" y2="${y0}" stroke="#777" stroke-width="0.8"/>`;
    } else if (e.type === "spotlight") {
      g += `<circle cx="${(x0 + x1) / 2}" cy="${(y0 + y1) / 2}" r="5" fill="#333"/>`;
      continue;
    } else if (e.shape === "cylinder" && e.type !== "table") {
      g += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${Math.min(w / 2, 14)}" fill="${fillFor(e)}" fill-opacity="0.92" stroke="#111" stroke-width="1"/>`;
    } else {
      g += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${fillFor(e)}" fill-opacity="${e.type === "platform" ? 1 : 0.92}" stroke="#111" stroke-width="${e.type === "wall" ? 1.4 : 1}"/>`;
    }
    if (e.text && w > 50 && h > 16 && ["wall", "header_fascia", "counter", "hanging_sign", "totem", "lightbox"].includes(e.type)) {
      const fs = Math.min(h * 0.45, (w / Math.max(4, e.text.length)) * 1.6, 34);
      const n = parseInt(fillFor(e).slice(1), 16);
      const light = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.6;
      g += `<text x="${(x0 + x1) / 2}" y="${e.type === "wall" ? y0 + h * 0.35 : (y0 + y1) / 2}" font-size="${fs.toFixed(1)}" font-weight="700" fill="${light ? "#111" : "#fff"}" text-anchor="middle" dominant-baseline="middle">${esc(e.text)}</text>`;
    }
    // ملصق المقاس للعناصر الأساسية
    if (!opts.compact && ["screen", "lightbox", "counter", "storage_room", "totem", "header_fascia", "hanging_sign"].includes(e.type) && w > 30) {
      labels.push({ x: (x0 + x1) / 2, y: e.type === "header_fascia" || e.type === "hanging_sign" ? y0 - 6 : y1 - 6, text: `${mmTxt(p.u1 - p.u0)}×${mmTxt(e.height)}` });
    }
  }
  for (const l of labels) g += `<text x="${l.x}" y="${l.y}" font-size="11" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke" text-anchor="middle" direction="ltr">${l.text}</text>`;

  // الأرض
  g += `<line x1="${X(-span / 2) - 50}" y1="${Y(0)}" x2="${X(span / 2) + 50}" y2="${Y(0)}" stroke="#111" stroke-width="2.5"/>`;
  // مقياس إنسان 1.75 م
  const hx = X(span / 2) + 60;
  const hh = 1.75 * s;
  g += `<g stroke="#999" stroke-width="2" fill="none"><circle cx="${hx}" cy="${Y(0) - hh + 11}" r="10"/><line x1="${hx}" y1="${Y(0) - hh + 21}" x2="${hx}" y2="${Y(0) - hh * 0.45}"/><line x1="${hx}" y1="${Y(0) - hh * 0.45}" x2="${hx - 12}" y2="${Y(0)}"/><line x1="${hx}" y1="${Y(0) - hh * 0.45}" x2="${hx + 12}" y2="${Y(0)}"/><line x1="${hx - 18}" y1="${Y(0) - hh * 0.72}" x2="${hx + 18}" y2="${Y(0) - hh * 0.72}"/></g>`;

  // أبعاد: العرض الكلي وارتفاع أعلى عنصر
  const dimY = Y(0) + 40;
  const tick = (x: number, y: number) => `<line x1="${x - 6}" y1="${y + 6}" x2="${x + 6}" y2="${y - 6}" stroke="#111" stroke-width="1.5"/>`;
  g += `<line x1="${X(-span / 2)}" y1="${dimY}" x2="${X(span / 2)}" y2="${dimY}" stroke="#111" stroke-width="1"/>${tick(X(-span / 2), dimY)}${tick(X(span / 2), dimY)}`;
  g += `<text x="${X(0)}" y="${dimY + 22}" font-size="15" text-anchor="middle" direction="ltr">${mmTxt(span)} mm</text>`;
  const top = Math.max(0, ...items.filter((p) => p.e.type !== "hanging_sign" && p.e.type !== "spotlight").map((p) => p.y1));
  if (top > 0) {
    const dx = X(-span / 2) - 40;
    g += `<line x1="${dx}" y1="${Y(0)}" x2="${dx}" y2="${Y(top)}" stroke="#111" stroke-width="1"/>${tick(dx, Y(0))}${tick(dx, Y(top))}`;
    g += `<text x="${dx - 10}" y="${(Y(0) + Y(top)) / 2}" font-size="14" text-anchor="middle" transform="rotate(-90 ${dx - 10} ${(Y(0) + Y(top)) / 2})" direction="ltr">${mmTxt(top)} mm</text>`;
  }

  const title = `${ELEVATION_LABELS[side][lang]}`;
  const scale = lang === "ar" ? "المقاسات بالمليمتر · مقياس 1:50 عند الطباعة على A3" : "Dimensions in mm · 1:50 on A3";
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${VW.toFixed(0)}" height="${VH.toFixed(0)}" viewBox="0 0 ${VW.toFixed(0)} ${VH.toFixed(0)}" font-family="IBM Plex Sans Arabic, Tahoma, Arial, sans-serif">
<rect width="100%" height="100%" fill="#fff"/>
<text x="${VW / 2}" y="36" font-size="20" font-weight="700" text-anchor="middle">${esc(title)}</text>
${opts.compact ? "" : `<text x="${VW / 2}" y="58" font-size="12" fill="#777" text-anchor="middle">${esc(spec.title)} · ${scale}</text>`}
${g}
</svg>`;
}

export const ELEVATION_SIDES: ElevationSide[] = ["front", "left", "right", "back"];

/** كل الواجهات في ملف DXF واحد (مم)، الواجهات جنب بعض بمسافة 1.5 م. نصوص DXF دايماً إنجليزي (ASCII) عشان برامج CAD */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function elevationsDxf(spec: BoothSpec, _lang: "ar" | "en" = "ar"): string {
  const out: string[] = [];
  const f = (n: number) => (Math.round(n * 100) / 100).toString();
  const ascii = (s: string) => s.replace(/[^\x20-\x7e]/g, "").trim() || "-";
  const line = (x1: number, y1: number, x2: number, y2: number, layer: string) =>
    out.push("0", "LINE", "8", layer, "10", f(x1), "20", f(y1), "30", "0", "11", f(x2), "21", f(y2), "31", "0");
  const text = (x: number, y: number, h: number, s: string, layer = "TEXT") => out.push("0", "TEXT", "8", layer, "10", f(x), "20", f(y), "30", "0", "40", f(h), "1", ascii(s));
  const names: Record<ElevationSide, string> = { front: "FRONT ELEVATION", back: "BACK ELEVATION", left: "LEFT ELEVATION", right: "RIGHT ELEVATION" };
  let ox = 0;
  const H = spec.footprint.maxHeight * 1000;
  for (const side of ELEVATION_SIDES) {
    const { items, span } = projectElements(spec, side);
    const S = span * 1000;
    const U = (u: number) => ox + (u * 1000 + S / 2);
    line(ox - 300, 0, ox + S + 300, 0, "GROUND");
    line(ox - 300, H, ox + S + 300, H, "MAX_HEIGHT");
    for (const p of items) {
      if (p.e.type === "spotlight") continue;
      const layer = p.e.type.toUpperCase();
      const x0 = U(p.u0),
        x1 = U(p.u1),
        y0 = p.y0 * 1000,
        y1 = p.y1 * 1000;
      line(x0, y0, x1, y0, layer);
      line(x1, y0, x1, y1, layer);
      line(x1, y1, x0, y1, layer);
      line(x0, y1, x0, y0, layer);
    }
    line(ox, -400, ox + S, -400, "DIMS");
    text(ox + S / 2 - 300, -650, 120, `${Math.round(S)} mm`, "DIMS");
    text(ox, H + 300, 180, names[side], "TITLES");
    ox += S + 1500;
  }
  return ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS", "70", "4", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES", ...out, "0", "ENDSEC", "0", "EOF"].join("\r\n");
}
