import type { BoothElement, BoothSpec } from "../schema";
import { wallTextAnchor } from "../textAnchor";
import { isSafeImageDataUrl } from "../safeImage";
import { tr, type Lang } from "../i18n";

/* ------------------------------------------------------------------ */
/*  DXF (R12 ASCII) — مخطط أرضي + قطع ألواح التصنيع، الوحدة: مم          */
/* ------------------------------------------------------------------ */

class Dxf {
  private out: string[] = [];
  line(x1: number, y1: number, x2: number, y2: number, layer = "0") {
    this.out.push("0", "LINE", "8", layer, "10", f(x1), "20", f(y1), "30", "0", "11", f(x2), "21", f(y2), "31", "0");
  }
  rect(x: number, y: number, w: number, h: number, layer = "0") {
    this.poly(
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
      layer,
    );
  }
  poly(pts: [number, number][], layer = "0") {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length];
      this.line(a[0], a[1], b[0], b[1], layer);
    }
  }
  circle(x: number, y: number, r: number, layer = "0") {
    this.out.push("0", "CIRCLE", "8", layer, "10", f(x), "20", f(y), "30", "0", "40", f(r));
  }
  text(x: number, y: number, h: number, s: string, layer = "TEXT") {
    this.out.push("0", "TEXT", "8", layer, "10", f(x), "20", f(y), "30", "0", "40", f(h), "1", ascii(s));
  }
  toString() {
    return ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS", "70", "4", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES", ...this.out, "0", "ENDSEC", "0", "EOF"].join("\r\n");
  }
}
const f = (n: number) => (Math.round(n * 100) / 100).toString();
const ascii = (s: string) => s.replace(/[^\x20-\x7e]/g, "").trim() || "-";
const mm = (m: number) => Math.round(m * 1000);

export function footprintCorners(e: BoothElement): [number, number][] {
  const a = (e.rotationY * Math.PI) / 180;
  const c = Math.cos(a),
    s = Math.sin(a);
  const hw = e.width / 2,
    hd = e.depth / 2;
  // دوران Three.js حول Y: x' = x cos + z sin ، z' = -x sin + z cos
  return (
    [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ] as [number, number][]
  ).map(([lx, lz]) => [e.x + lx * c + lz * s, e.z - lx * s + lz * c]);
}

/** مخطط أرضي DXF: محور Y في الرسم = -Z (الممر لتحت) */
export function floorPlanDxf(spec: BoothSpec): string {
  const d = new Dxf();
  const { width: W, depth: D } = spec.footprint;
  d.rect(mm(-W / 2), mm(-D / 2), mm(W), mm(D), "FOOTPRINT");
  for (const e of spec.elements) {
    if (e.type === "platform") continue;
    const layer = e.type.toUpperCase();
    if (e.shape === "cylinder" || e.shape === "ring") {
      d.circle(mm(e.x), mm(-e.z), mm(e.width / 2), layer);
    } else {
      d.poly(
        footprintCorners(e).map(([x, z]) => [mm(x), mm(-z)]),
        layer,
      );
    }
    d.text(mm(e.x) - 150, mm(-e.z), 70, e.id, "LABELS");
  }
  // أبعاد
  const yb = mm(D / 2) + 400;
  d.line(mm(-W / 2), -yb, mm(W / 2), -yb, "DIMS");
  d.text(-200, -yb - 180, 120, `${mm(W)} mm`, "DIMS");
  const xb = mm(W / 2) + 400;
  d.line(xb, mm(-D / 2), xb, mm(D / 2), "DIMS");
  d.text(xb + 80, 0, 120, `${mm(D)} mm`, "DIMS");
  d.text(mm(-W / 2), -yb - 500, 150, "AISLE / FRONT", "DIMS");
  return d.toString();
}

export interface PanelPiece {
  elementId: string;
  label: string;
  part: string;
  material: string;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  qty: number;
}

const SHEET_W = 1220;
const SHEET_H = 2440;

/** قائمة القطع (Cut list): تقسيم الحوائط والعناصر لألواح قياسية 1220×2440 */
export function cutList(spec: BoothSpec, lang: Lang = "ar"): PanelPiece[] {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const pieces: PanelPiece[] = [];
  const split = (e: BoothElement, part: string, w: number, h: number, t: number) => {
    const cols = Math.ceil(w / SHEET_W);
    const rows = Math.ceil(h / SHEET_H);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const pw = c === cols - 1 ? w - SHEET_W * (cols - 1) : SHEET_W;
        const ph = r === rows - 1 ? h - SHEET_H * (rows - 1) : SHEET_H;
        const existing = pieces.find((p) => p.elementId === e.id && p.part === part && p.widthMm === pw && p.heightMm === ph);
        if (existing) existing.qty++;
        else pieces.push({ elementId: e.id, label: e.label, part, material: e.material, widthMm: pw, heightMm: ph, thicknessMm: t, qty: 1 });
      }
    }
  };
  for (const e of spec.elements) {
    const W = mm(e.width),
      D = mm(e.depth),
      H = mm(e.height);
    switch (e.type) {
      case "wall":
        split(e, t("واجهة أمامية", "Front face"), W, H, 18);
        split(e, t("واجهة خلفية", "Back face"), W, H, 18);
        break;
      case "storage_room":
        split(e, t("حوائط الغرفة", "Room walls"), 2 * (W + D), H, 18);
        split(e, t("سقف", "Ceiling"), W, D, 12);
        break;
      case "counter":
        split(e, t("واجهة", "Front"), W, H, 18);
        split(e, t("جوانب", "Sides"), D, H, 18);
        split(e, t("جوانب", "Sides"), D, H, 18);
        split(e, t("سطح", "Top"), W + 60, D + 60, 25);
        break;
      case "header_fascia":
        split(e, t("لوح هيدر", "Header panel"), W, H, 10);
        break;
      case "totem":
      case "column":
        split(e, t("أوجه", "Faces"), 2 * (W + D), H, 12);
        break;
      case "shelf":
        split(e, t("ظهر", "Back"), W, H, 18);
        split(e, t("رفوف", "Shelves"), W, 4 * D, 18);
        break;
      case "platform":
        if (e.height >= 0.05) split(e, t("سطح أرضية مرفوعة", "Raised floor deck"), W, D, 18);
        break;
    }
  }
  return pieces;
}

export function cutListDxf(pieces: PanelPiece[]): string {
  const d = new Dxf();
  let x = 0,
    y = 0,
    rowH = 0;
  const maxRow = 12000;
  for (const p of pieces) {
    for (let q = 0; q < p.qty; q++) {
      if (x + p.widthMm > maxRow) {
        x = 0;
        y += rowH + 400;
        rowH = 0;
      }
      d.rect(x, y, p.widthMm, p.heightMm, "CUT");
      d.text(x + 40, y + p.heightMm / 2, 60, `${p.elementId} ${p.widthMm}x${p.heightMm}x${p.thicknessMm}`, "LABELS");
      x += p.widthMm + 200;
      rowH = Math.max(rowH, p.heightMm);
    }
  }
  return d.toString();
}

/* ------------------------------------------------------------------ */
/*  SVG — ملفات طباعة بالمقاس الحقيقي + مخطط أرضي                     */
/* ------------------------------------------------------------------ */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface PrintFile {
  name: string;
  label: string;
  widthMm: number;
  heightMm: number;
  svg: string;
}

const BLEED = 30;

function lum(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

function graphicSvg(opts: {
  w: number;
  h: number;
  bg: string;
  primary: string;
  accent: string;
  text: string;
  sub?: string;
  logo?: string | null;
  variant: "wall" | "band" | "panel";
  title: string;
  anchor?: { cx: number; cy: number; maxW: number };
}) {
  const { w, h, bg, primary, accent, text, sub, logo, variant, title, anchor } = opts;
  const B = BLEED;
  const TW = w + 2 * B,
    TH = h + 2 * B;
  const fgBase = variant === "panel" ? primary : bg;
  const fg = lum(fgBase) > 0.6 ? "#111318" : "#ffffff";
  const cx = B + (variant === "wall" ? w * (anchor?.cx ?? 0.62) : w / 2);
  const maxW = variant === "wall" ? w * (anchor?.maxW ?? 0.6) : w * 0.88;
  let size = variant === "band" ? h * 0.5 : Math.min(h * 0.14, w * 0.12);
  size = Math.min(size, (maxW / Math.max(4, text.length)) * 1.8);
  let ty = B + (variant === "wall" && anchor ? h * anchor.cy : h / 2);
  let body = "";
  if (variant === "wall") {
    body += `<polygon points="0,${TH} ${B + w * 0.28},${TH} ${B + w * 0.12},0 0,0" fill="${primary}" opacity="0.9"/>`;
    body += `<polygon points="${B + w * 0.28},${TH} ${B + w * 0.31},${TH} ${B + w * 0.15},0 ${B + w * 0.12},0" fill="${accent}" opacity="0.9"/>`;
  }
  if (logo && isSafeImageDataUrl(logo)) {
    if (variant === "band") {
      const lh = h * 0.7;
      body += `<image href="${esc(logo)}" x="${B + w * 0.04}" y="${B + (h - lh) / 2}" height="${lh}" width="${lh * 3}" preserveAspectRatio="xMinYMid meet"/>`;
    } else {
      const lh = Math.min(h * 0.32, w * 0.25);
      body += `<image href="${esc(logo)}" x="${cx - w * 0.25}" y="${ty - lh * 0.55}" width="${w * 0.5}" height="${lh}" preserveAspectRatio="xMidYMid meet"/>`;
      ty = ty + lh * 0.6;
    }
  }
  body += `<text x="${cx}" y="${ty}" font-family="Segoe UI, Tahoma, Arial, sans-serif" font-weight="800" font-size="${size}" fill="${fg}" text-anchor="middle" dominant-baseline="middle" textLength="${Math.min(maxW, size * text.length * 0.62)}" lengthAdjust="spacingAndGlyphs">${esc(text)}</text>`;
  if (sub && variant !== "band") {
    body += `<rect x="${cx - size * 0.8}" y="${ty + size * 0.5}" width="${size * 1.6}" height="${Math.max(2, size * 0.05)}" fill="${accent}"/>`;
    body += `<text x="${cx}" y="${ty + size * 0.85}" font-family="Segoe UI, Tahoma, Arial, sans-serif" font-size="${size * 0.38}" fill="${fg}" opacity="0.85" text-anchor="middle" dominant-baseline="middle">${esc(sub)}</text>`;
  }
  // علامات القص (Crop marks)
  const cm = (x: number, y: number, dx: number, dy: number) => `<line x1="${x}" y1="${y}" x2="${x + dx}" y2="${y + dy}" stroke="#000" stroke-width="0.5"/>`;
  const marks = [
    cm(B, 0, 0, B * 0.7),
    cm(0, B, B * 0.7, 0),
    cm(B + w, 0, 0, B * 0.7),
    cm(TW, B, -B * 0.7, 0),
    cm(B, TH, 0, -B * 0.7),
    cm(0, B + h, B * 0.7, 0),
    cm(B + w, TH, 0, -B * 0.7),
    cm(TW, B + h, -B * 0.7, 0),
  ].join("");
  const bgFill = variant === "panel" ? `url(#g)` : bg;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${TW}mm" height="${TH}mm" viewBox="0 0 ${TW} ${TH}">
<title>${esc(title)} — ${w}×${h} mm (+${B} mm bleed)</title>
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${primary}"/></linearGradient></defs>
<rect x="0" y="0" width="${TW}" height="${TH}" fill="${bgFill}"/>
${body}
<g id="crop-marks">${marks}</g>
</svg>`;
}

export function printFiles(spec: BoothSpec, brand: { companyName: string; tagline: string; logoDataUrl?: string | null }): PrintFile[] {
  const files: PrintFile[] = [];
  const { primary, accent } = spec.palette;
  for (const e of spec.elements) {
    if (!e.graphic && !e.text) continue;
    let w = mm(e.width),
      h = mm(e.height);
    let variant: "wall" | "band" | "panel" = "wall";
    let bg = e.color;
    let pri = e.type === "wall" ? primary : e.color;
    switch (e.type) {
      case "wall":
        break;
      case "header_fascia":
      case "counter":
        variant = "band";
        break;
      case "hanging_sign":
        variant = "band";
        w = e.shape === "square_ring" ? mm(2 * (e.width + e.depth)) : Math.round(Math.PI * e.width * 1000);
        break;
      case "totem":
      case "column":
        variant = "panel";
        w = e.shape === "cylinder" ? Math.round(Math.PI * e.width * 1000) : mm(2 * (e.width + e.depth));
        break;
      case "lightbox":
        variant = "panel";
        break;
      case "storage_room":
        break;
      default:
        variant = "panel";
    }
    if (variant === "panel") pri = e.color;
    if (variant === "panel" && e.type !== "lightbox") bg = spec.palette.secondary;
    files.push({
      name: `${e.id}_${w}x${h}mm.svg`,
      label: e.label,
      widthMm: w,
      heightMm: h,
      svg: graphicSvg({
        w,
        h,
        bg,
        primary: pri,
        accent,
        text: e.text || brand.companyName,
        sub: e.type === "wall" ? brand.tagline : undefined,
        logo: brand.logoDataUrl,
        variant,
        title: e.label,
        anchor: e.type === "wall" ? wallTextAnchor(e, spec) : undefined,
      }),
    });
  }
  return files;
}

/** مخطط أرضي SVG ملوّن بمقياس 1:50 للعرض والطباعة */
export function floorPlanSvg(spec: BoothSpec, lang: Lang = "ar"): string {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const { width: W, depth: D } = spec.footprint;
  const s = 100; // px لكل متر
  const pad = 120;
  const VW = W * s + pad * 2,
    VH = D * s + pad * 2 + 60;
  const X = (x: number) => pad + (x + W / 2) * s;
  const Y = (z: number) => pad + (z + D / 2) * s;
  let shapes = "";
  const order = [...spec.elements].sort((a, b) => (a.type === "platform" ? -1 : b.type === "platform" ? 1 : a.y - b.y));
  for (const e of order) {
    const fill = e.type === "platform" ? "#eef0f3" : e.type === "hanging_sign" || e.type === "spotlight" ? "none" : e.color;
    const stroke = e.type === "hanging_sign" ? "#d33" : "#333";
    const dash = e.type === "hanging_sign" ? ` stroke-dasharray="8 6"` : "";
    if (e.shape === "cylinder" || e.shape === "ring") {
      shapes += `<circle cx="${X(e.x)}" cy="${Y(e.z)}" r="${(e.width / 2) * s}" fill="${fill}" fill-opacity="0.85" stroke="${stroke}" stroke-width="1.5"${dash}/>`;
    } else {
      const pts = footprintCorners(e)
        .map(([x, z]) => `${X(x).toFixed(1)},${Y(z).toFixed(1)}`)
        .join(" ");
      shapes += `<polygon points="${pts}" fill="${fill}" fill-opacity="${e.type === "platform" ? 1 : 0.85}" stroke="${stroke}" stroke-width="${e.type === "platform" ? 2.5 : 1.2}"${dash}/>`;
    }
    if (!["platform", "chair", "spotlight"].includes(e.type)) {
      shapes += `<text x="${X(e.x)}" y="${Y(e.z)}" font-size="11" text-anchor="middle" dominant-baseline="middle" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(e.label)}</text>`;
    }
  }
  const dim = `
<line x1="${X(-W / 2)}" y1="${Y(D / 2) + 40}" x2="${X(W / 2)}" y2="${Y(D / 2) + 40}" stroke="#0b5cff" stroke-width="2"/>
<text x="${X(0)}" y="${Y(D / 2) + 60}" font-size="16" text-anchor="middle" fill="#0b5cff">${W} ${t("م", "m")}</text>
<line x1="${X(W / 2) + 40}" y1="${Y(-D / 2)}" x2="${X(W / 2) + 40}" y2="${Y(D / 2)}" stroke="#0b5cff" stroke-width="2"/>
<text x="${X(W / 2) + 60}" y="${Y(0)}" font-size="16" fill="#0b5cff" transform="rotate(90 ${X(W / 2) + 60} ${Y(0)})" text-anchor="middle">${D} ${t("م", "m")}</text>
<text x="${X(0)}" y="${VH - 20}" font-size="16" text-anchor="middle" fill="#666">⬇ ${t("ممر الزوار (الواجهة الأمامية)", "Visitor aisle (front)")}</text>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${VW}" height="${VH}" viewBox="0 0 ${VW} ${VH}" font-family="Tahoma, Arial, sans-serif" direction="${lang === "ar" ? "rtl" : "ltr"}">
<rect width="100%" height="100%" fill="#fff"/>
<text x="${VW / 2}" y="40" font-size="22" font-weight="bold" text-anchor="middle">${esc(spec.title)} — ${t("مخطط أرضي", "Floor plan")}</text>
${shapes}${dim}
</svg>`;
}
