import { openSidesFor } from "./generator";
import type { BoothElement, BoothInput, BoothSpec } from "./schema";
import { wallTextAnchor } from "./textAnchor";
import { localeOf, tr, type Lang } from "./i18n";
import { complianceChecks } from "./compliance";

/* ------------------------------------------------------------------ */
/*  تحليل التصميم: فحوصات عملية + خريطة رؤية اسم الشركة من الممر       */
/* ------------------------------------------------------------------ */

export type CheckLevel = "ok" | "info" | "warn" | "error";

export interface DesignCheck {
  id: string;
  level: CheckLevel;
  title: string;
  detail: string;
  elementIds?: string[];
  /** design = تجربة الزائر والهوية، build = التنفيذ واللوائح */
  group?: "design" | "build";
}

export interface Analysis {
  score: number;
  checks: DesignCheck[];
  /** نسبة نقاط الممر اللي شايفة اسم الشركة */
  visibility: number;
  heat: { x: number; z: number; v: number }[];
  heatStep: number;
  brandTargets: number;
  /** نسبة أرضية البوث الحرة اللي الزائر شايفها من الممر */
  openness: number;
  /** السعة المريحة (زائر في نفس الوقت، 1.5 م² للفرد) */
  capacity: number;
}

type V3 = [number, number, number];

const FLOOR_TYPES = new Set(["counter", "table", "chair", "storage_room", "shelf", "totem", "brochure_stand", "plant", "column", "wall"]);
const NOT_BLOCKING = new Set(["platform", "spotlight"]);

function footprintAabb(e: BoothElement) {
  const a = (e.rotationY * Math.PI) / 180;
  const hx = (Math.abs(Math.cos(a)) * e.width + Math.abs(Math.sin(a)) * e.depth) / 2;
  const hz = (Math.abs(Math.sin(a)) * e.width + Math.abs(Math.cos(a)) * e.depth) / 2;
  return { x0: e.x - hx, x1: e.x + hx, z0: e.z - hz, z1: e.z + hz };
}

/** هل القطعة المستقيمة p→q بتعدّي جوه صندوق العنصر؟ (Slab test في محاور العنصر) */
export function segmentHitsElement(p: V3, q: V3, e: BoothElement, shrink = 0.02): boolean {
  const a = (e.rotationY * Math.PI) / 180;
  const c = Math.cos(a),
    s = Math.sin(a);
  // تحويل للمحاور المحلية: lx = dx·c − dz·s ، lz = dx·s + dz·c
  const toLocal = ([x, y, z]: V3): V3 => {
    const dx = x - e.x,
      dz = z - e.z;
    return [dx * c - dz * s, y - e.y, dx * s + dz * c];
  };
  const P = toLocal(p),
    Q = toLocal(q);
  const r = e.shape === "cylinder" || e.shape === "ring" ? e.width / 2 : 0;
  const min: V3 = [-(r || e.width / 2) + shrink, shrink, -(r || e.depth / 2) + shrink];
  const max: V3 = [(r || e.width / 2) - shrink, e.height - shrink, (r || e.depth / 2) - shrink];
  let t0 = 0,
    t1 = 1;
  for (let i = 0; i < 3; i++) {
    const d = Q[i] - P[i];
    if (Math.abs(d) < 1e-9) {
      if (P[i] < min[i] || P[i] > max[i]) return false;
      continue;
    }
    let ta = (min[i] - P[i]) / d,
      tb = (max[i] - P[i]) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}

interface Target {
  e: BoothElement;
  point: V3;
  /** اتجاه وش العنصر (null = ظاهر من كل الجهات) */
  normal: [number, number] | null;
}

function brandTargets(spec: BoothSpec): Target[] {
  const out: Target[] = [];
  for (const e of spec.elements) {
    if (!e.text && !e.graphic) continue;
    if (!["wall", "header_fascia", "hanging_sign", "totem", "counter", "lightbox"].includes(e.type)) continue;
    const a = (e.rotationY * Math.PI) / 180;
    const n: [number, number] = [Math.sin(a), Math.cos(a)];
    let lx = 0;
    let y = e.y + e.height * 0.6;
    if (e.type === "wall") {
      const an = wallTextAnchor(e, spec);
      lx = (an.cx - 0.5) * e.width;
      y = e.y + e.height * (1 - an.cy);
    }
    // نقطة على الوش الأمامي (+Z المحلي) قدام السطح بشوية
    const lz = e.depth / 2 + 0.03;
    const c = Math.cos(a),
      s = Math.sin(a);
    const point: V3 = [e.x + lx * c + lz * s, y, e.z - lx * s + lz * c];
    const around = e.type === "hanging_sign" || e.type === "totem" || e.shape === "cylinder" || e.shape === "ring";
    out.push({ e, point: around ? [e.x, y, e.z] : point, normal: around ? null : n });
  }
  return out;
}

function visibleCount(eye: V3, targets: Target[], blockers: BoothElement[]) {
  let n = 0;
  for (const t of targets) {
    const dx = eye[0] - t.point[0],
      dz = eye[2] - t.point[2];
    const len = Math.hypot(dx, dz) || 1;
    if (t.normal && (dx * t.normal[0] + dz * t.normal[1]) / len < 0.17) continue; // من ورا أو بزاوية حادة جداً
    if (len > 18) continue;
    let blocked = false;
    for (const b of blockers) {
      if (b === t.e) continue;
      if (segmentHitsElement(eye, t.point, b)) {
        blocked = true;
        break;
      }
    }
    if (!blocked) n++;
  }
  return n;
}

export function analyzeDesign(spec: BoothSpec, input: BoothInput, lang: Lang = "ar"): Analysis {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const sep = t("، ", ", ");
  const m = t("م", "m");
  const { width: W, depth: D, maxHeight: H } = spec.footprint;
  const area = W * D;
  const checks: DesignCheck[] = [];
  const els = spec.elements.filter((e) => e.type !== "platform");
  const floorEls = els.filter((e) => FLOOR_TYPES.has(e.type) && e.y < 0.3);
  const L = (e: BoothElement) => (lang === "en" ? `"${e.label}"` : `«${e.label}»`);

  // 1) الحدود والارتفاع
  const outside = els.filter((e) => {
    const b = footprintAabb(e);
    return b.x0 < -W / 2 - 0.01 || b.x1 > W / 2 + 0.01 || b.z0 < -D / 2 - 0.01 || b.z1 > D / 2 + 0.01 || e.y + e.height > H + 0.01;
  });
  checks.push(
    outside.length
      ? { id: "bounds", level: "error", title: t("عناصر خارج حدود البوث أو أعلى من المسموح", "Elements outside the booth or above the height limit"), detail: outside.map(L).join(sep), elementIds: outside.map((e) => e.id) }
      : { id: "bounds", level: "ok", title: t("كل العناصر جوه الحدود وتحت أقصى ارتفاع", "All elements are within bounds and under the max height"), detail: `${W}×${D} ${m} · ${t("حتى", "up to")} ${H} ${m}` },
  );

  // 2) تداخل العناصر
  const overlaps: [BoothElement, BoothElement][] = [];
  for (let i = 0; i < floorEls.length; i++)
    for (let j = i + 1; j < floorEls.length; j++) {
      const a = floorEls[i],
        b = floorEls[j];
      if ((a.type === "chair" && b.type === "table") || (a.type === "table" && b.type === "chair") || (a.type === "chair" && b.type === "chair")) continue;
      if (a.type === "wall" && b.type === "wall") continue;
      const A = footprintAabb(a),
        B = footprintAabb(b);
      const ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0);
      const oz = Math.min(A.z1, B.z1) - Math.max(A.z0, B.z0);
      const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (ox > 0.05 && oz > 0.05 && oy > 0.05) overlaps.push([a, b]);
    }
  checks.push(
    overlaps.length
      ? { id: "overlap", level: "error", title: t(`تداخل بين ${overlaps.length} زوج من العناصر`, `${overlaps.length} overlapping element pair${overlaps.length > 1 ? "s" : ""}`), detail: overlaps.slice(0, 4).map(([a, b]) => `${L(a)} ${t("مع", "with")} ${L(b)}`).join(sep), elementIds: overlaps.flat().map((e) => e.id) }
      : { id: "overlap", level: "ok", title: t("مفيش عناصر متداخلة", "No overlapping elements"), detail: t("كل العناصر الأرضية منفصلة", "All floor elements are separated") },
  );

  // 3) الممرات الداخلية (أقل من 0.8 م بين عنصرين)
  const narrow: [BoothElement, BoothElement, number][] = [];
  const movable = floorEls.filter((e) => e.type !== "wall" && e.type !== "chair" && e.type !== "plant" && e.type !== "brochure_stand");
  for (let i = 0; i < movable.length; i++)
    for (let j = i + 1; j < movable.length; j++) {
      const A = footprintAabb(movable[i]),
        B = footprintAabb(movable[j]);
      const gx = Math.max(A.x0, B.x0) - Math.min(A.x1, B.x1);
      const gz = Math.max(A.z0, B.z0) - Math.min(A.z1, B.z1);
      const gap = gx > 0 && gz > 0 ? Math.hypot(gx, gz) : Math.max(gx, gz);
      if (gap > 0.05 && gap < 0.8) narrow.push([movable[i], movable[j], gap]);
    }
  checks.push(
    narrow.length
      ? { id: "aisles", level: "warn", title: t("ممرات داخلية ضيقة (أقل من 80 سم)", "Narrow internal aisles (under 80 cm)"), detail: narrow.slice(0, 3).map(([a, b, g]) => `${L(a)} ${t("و", "&")} ${L(b)}: ${Math.round(g * 100)} ${t("سم", "cm")}`).join(sep), elementIds: narrow.flatMap(([a, b]) => [a.id, b.id]) }
      : { id: "aisles", level: "ok", title: t("الممرات الداخلية مريحة", "Comfortable internal aisles"), detail: t("المسافات بين العناصر 80 سم أو أكتر", "Gaps between elements are 80 cm or more") },
  );

  // 4) المساحة الحرة والسعة
  const used = floorEls.filter((e) => e.type !== "wall").reduce((s, e) => s + (e.shape === "cylinder" ? Math.PI * (e.width / 2) ** 2 : e.width * e.depth), 0);
  const free = Math.max(0, area - used - els.filter((e) => e.type === "wall").reduce((s, e) => s + e.width * e.depth, 0));
  const freePct = free / area;
  const cap = Math.floor(free / 1.5);
  checks.push({
    id: "space",
    level: freePct < 0.35 ? "warn" : "ok",
    title: t(`مساحة حركة حرة ${Math.round(freePct * 100)}%`, `${Math.round(freePct * 100)}% free circulation space`),
    detail: freePct < 0.35 ? t("البوث مزدحم: شيل عنصر أو صغّر الأثاث عشان الزوار يتحركوا براحة", "The booth is crowded: remove an element or use smaller furniture so visitors can move freely") : t("توازن كويس بين العناصر ومساحة الحركة", "Good balance between elements and circulation space"),
  });
  if (input.visitorsCapacity)
    checks.push({
      id: "capacity",
      level: cap < input.visitorsCapacity * 0.8 ? "warn" : "ok",
      title: t(`السعة المريحة حوالي ${cap} زائر`, `Comfortable capacity: about ${cap} visitors`),
      detail: cap < input.visitorsCapacity * 0.8 ? t(`أقل من المطلوب (${input.visitorsCapacity}). المعدل المريح 1.5 م² للفرد`, `Below the target (${input.visitorsCapacity}). Comfortable density is 1.5 m² per person`) : t(`تكفي العدد المطلوب (${input.visitorsCapacity})`, `Enough for the target (${input.visitorsCapacity})`),
    });

  // 5) الشاشات: محجوبة؟ وارتفاعها مناسب؟
  const open = spec.openSides.length ? spec.openSides : openSidesFor(input.boothType);
  const blockers = els.filter((e) => !NOT_BLOCKING.has(e.type));
  const frontEye: V3 = [0, 1.6, D / 2 + 1.5];
  const screens = els.filter((e) => e.type === "screen");
  const hidden: BoothElement[] = [];
  const badHeight: BoothElement[] = [];
  for (const sc of screens) {
    const a = (sc.rotationY * Math.PI) / 180;
    const lz = sc.depth / 2 + 0.03;
    const pt: V3 = [sc.x + lz * Math.sin(a), sc.y + sc.height / 2, sc.z + lz * Math.cos(a)];
    const eyes: V3[] = [frontEye, [-W / 3, 1.6, D / 2 + 1.2], [W / 3, 1.6, D / 2 + 1.2]];
    if (open.includes("left")) eyes.push([-W / 2 - 1.2, 1.6, 0]);
    if (open.includes("right")) eyes.push([W / 2 + 1.2, 1.6, 0]);
    const seen = eyes.some((eye) => {
      const dx = eye[0] - pt[0],
        dz = eye[2] - pt[2];
      if (dx * Math.sin(a) + dz * Math.cos(a) <= 0) return false;
      return !blockers.some((b) => b !== sc && segmentHitsElement(eye, pt, b));
    });
    if (!seen) hidden.push(sc);
    const mid = sc.y + sc.height / 2;
    if (mid < 1.1 || mid > 2.6) badHeight.push(sc);
  }
  if (screens.length) {
    checks.push(
      hidden.length
        ? { id: "screens", level: "warn", title: t(`${hidden.length} شاشة مش باينة من الممر`, `${hidden.length} screen${hidden.length > 1 ? "s" : ""} not visible from the aisle`), detail: t(`${hidden.map(L).join(sep)} محجوبة بعناصر قدامها أو بتبص لجوه`, `${hidden.map(L).join(sep)} blocked by elements in front or facing inward`), elementIds: hidden.map((e) => e.id) }
        : { id: "screens", level: "ok", title: t("كل الشاشات باينة من الممر", "All screens are visible from the aisle"), detail: t(`${screens.length} شاشة`, `${screens.length} screen${screens.length > 1 ? "s" : ""}`) },
    );
    if (badHeight.length) checks.push({ id: "screen-h", level: "warn", title: t("ارتفاع بعض الشاشات مش مريح للمشاهدة", "Some screens are at an uncomfortable viewing height"), detail: t(`${badHeight.map(L).join(sep)}: يفضّل منتصف الشاشة بين 1.2 و 2.4 م`, `${badHeight.map(L).join(sep)}: keep the screen center between 1.2 and 2.4 m`), elementIds: badHeight.map((e) => e.id) });
  }

  // 6) رؤية اسم الشركة من الممرات (خريطة حرارية)
  const targets = brandTargets(spec);
  const step = Math.max(0.5, Math.round((Math.max(W, D) / 16) * 2) / 2);
  const heat: Analysis["heat"] = [];
  const band = 4;
  for (let x = -W / 2 - band + step / 2; x < W / 2 + band; x += step)
    for (let z = -D / 2 - band + step / 2; z < D / 2 + band; z += step) {
      const inside = Math.abs(x) < W / 2 && Math.abs(z) < D / 2;
      if (inside) continue;
      // الممر قدام الجوانب المفتوحة بس
      const side = z > D / 2 ? "front" : z < -D / 2 ? "back" : x < -W / 2 ? "left" : x > W / 2 ? "right" : null;
      if (!side || !open.includes(side)) continue;
      if ((side === "front" || side === "back") && Math.abs(x) > W / 2 + 1.5 && !(open.includes(x < 0 ? "left" : "right"))) continue;
      heat.push({ x, z, v: visibleCount([x, 1.6, z], targets, blockers) });
    }
  const seenPts = heat.filter((h) => h.v > 0).length;
  const visibility = heat.length ? seenPts / heat.length : 0;
  checks.push(
    !targets.length
      ? { id: "brand", level: "error", title: t("مفيش اسم شركة أو جرافيك ظاهر", "No visible company name or graphics"), detail: t("ضيف نص الشركة على حائط أو هيدر أو يافطة معلقة", "Add the company name to a wall, header or hanging sign") }
      : {
          id: "brand",
          level: visibility < 0.5 ? "warn" : "ok",
          title: t(`اسم الشركة باين من ${Math.round(visibility * 100)}% من الممر`, `Company name visible from ${Math.round(visibility * 100)}% of the aisle`),
          detail: visibility < 0.5 ? t("زوّد عنصر عالي باسم الشركة (هيدر أو يافطة معلقة أو توتم) عشان يبان من بعيد", "Add a tall branded element (header, hanging sign or totem) so it can be seen from afar") : t("رؤية قوية للهوية من الممر", "Strong brand visibility from the aisle"),
        },
  );
  const tallBrand = targets.some((t) => t.e.y + t.e.height >= 2.5);
  if (targets.length && !tallBrand) checks.push({ id: "brand-high", level: "warn", title: t("الهوية مش فوق مستوى الزحمة", "Branding is not above crowd level"), detail: t("يفضّل عنصر باسم الشركة أعلى من 2.5 م عشان يبان فوق رؤوس الزوار", "Place a branded element above 2.5 m so it shows over visitors' heads") });

  // 7) الإضاءة
  const spots = els.filter((e) => e.type === "spotlight").length;
  const needSpots = Math.ceil(area / 6);
  checks.push({
    id: "light",
    level: spots < needSpots * 0.5 ? "warn" : "ok",
    title: t(`${spots} سبوت لايت`, `${spots} spotlight${spots === 1 ? "" : "s"}`),
    detail: spots < needSpots * 0.5 ? t(`المقترح حوالي ${needSpots} (سبوت لكل 6 م²) عشان البوث يبان أوضح في القاعة`, `About ${needSpots} recommended (one per 6 m²) so the booth stands out in the hall`) : t("إضاءة كافية لمساحة البوث", "Lighting is sufficient for the booth size"),
  });

  // 8) الأرضية المرفوعة والوصول
  const plat = spec.elements.find((e) => e.type === "platform");
  if (plat && plat.height > 0.05) checks.push({ id: "ramp", level: "warn", title: t(`أرضية مرفوعة ${Math.round(plat.height * 100)} سم`, `${Math.round(plat.height * 100)} cm raised floor`), detail: t("لازم رامب لكراسي العجل وحافة واضحة بلون مختلف لتجنب التعثر", "Add a wheelchair ramp and a contrasting edge to prevent tripping") });

  // 9) الاستقبال
  const counter = els.find((e) => e.type === "counter");
  if (counter && counter.z < -D * 0.15) checks.push({ id: "counter", level: "warn", title: t("كاونتر الاستقبال بعيد عن الممر", "Reception counter is far from the aisle"), detail: t("قرّبه من الواجهة عشان يستقبل الزوار أول ما يدخلوا", "Move it toward the front to greet visitors as they enter"), elementIds: [counter.id] });

  // 10) الميزانية
  if (input.budget)
    checks.push(
      spec.cost.total > input.budget
        ? { id: "budget", level: "warn", title: t(`أعلى من الميزانية بـ ${Math.round(((spec.cost.total - input.budget) / input.budget) * 100)}%`, `${Math.round(((spec.cost.total - input.budget) / input.budget) * 100)}% over budget`), detail: t("جرّب البديل الاقتصادي أو شيل عناصر غير أساسية", "Try the economy option or remove non-essential elements") }
        : { id: "budget", level: "ok", title: t("داخل الميزانية", "Within budget"), detail: `${t("متبقي", "Remaining")} ${Math.round(input.budget - spec.cost.total).toLocaleString(localeOf(lang))} ${spec.cost.currency}` },
    );

  // 11) الانفتاح: قد إيه الزائر شايف جوه البوث من الممر (بوث مقفول = زوار أقل)
  const occupied = blockers.map(footprintAabb);
  const pts: V3[] = [];
  for (let x = -W / 2 + 0.25; x < W / 2; x += 0.5)
    for (let z = -D / 2 + 0.25; z < D / 2; z += 0.5) if (!occupied.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) pts.push([x, 1.1, z]);
  const eyes: V3[] = [];
  const along = (n: number) => Array.from({ length: Math.max(2, Math.ceil(n)) + 1 }, (_, i) => -n / 2 + (i * n) / Math.max(2, Math.ceil(n)));
  if (open.includes("front")) along(W).forEach((x) => eyes.push([x, 1.6, D / 2 + 1.5]));
  if (open.includes("back")) along(W).forEach((x) => eyes.push([x, 1.6, -D / 2 - 1.5]));
  if (open.includes("left")) along(D).forEach((z) => eyes.push([-W / 2 - 1.5, 1.6, z]));
  if (open.includes("right")) along(D).forEach((z) => eyes.push([W / 2 + 1.5, 1.6, z]));
  const seenIn = pts.filter((p) => eyes.some((eye) => !blockers.some((b) => segmentHitsElement(eye, p, b)))).length;
  const openness = pts.length ? seenIn / pts.length : 0;
  checks.push({
    id: "open",
    level: openness < 0.45 ? "warn" : "ok",
    title: t(`${Math.round(openness * 100)}% من البوث باين من الممر`, `${Math.round(openness * 100)}% of the booth is visible from the aisle`),
    detail: openness < 0.45 ? t("البوث مقفول: الزائر مش شايف اللي جوه فبيتردد يدخل. افتح الواجهة أو حرّك الحوائط والأرفف للخلف", "The booth feels closed: visitors can't see inside and hesitate to enter. Open the front or move walls and shelves back") : t("واجهة مفتوحة وجاذبة للدخول", "Open, inviting frontage"),
  });

  for (const c of checks) c.group = "design";
  checks.push(...complianceChecks(spec, input, lang));

  const penalty = checks.reduce((s, c) => s + (c.group === "build" ? (c.level === "error" ? 12 : c.level === "warn" ? 4 : 0) : c.level === "error" ? 18 : c.level === "warn" ? 7 : 0), 0);
  const score = Math.max(0, Math.min(100, Math.round(100 - penalty + (visibility - 0.6) * 10)));
  return { score, checks, visibility, heat, heatStep: step, brandTargets: targets.length, openness, capacity: cap };
}

/** خريطة حرارية SVG: المخطط + نقاط الممر حسب عدد عناصر الهوية الظاهرة */
export function heatmapSvg(spec: BoothSpec, a: Analysis, lang: Lang = "ar"): string {
  const { width: W, depth: D } = spec.footprint;
  const band = 4;
  const s = 40;
  const pad = 20;
  const VW = (W + band * 2) * s + pad * 2;
  const VH = (D + band * 2) * s + pad * 2 + 30;
  const X = (x: number) => pad + (x + W / 2 + band) * s;
  const Y = (z: number) => pad + (z + D / 2 + band) * s;
  const max = Math.max(1, ...a.heat.map((h) => h.v));
  let g = "";
  for (const h of a.heat) {
    const t = h.v / max;
    const fill = h.v === 0 ? "#f1d4d1" : `rgba(10,10,10,${(0.25 + 0.75 * t).toFixed(2)})`;
    g += `<rect x="${X(h.x - a.heatStep / 2) + 1}" y="${Y(h.z - a.heatStep / 2) + 1}" width="${a.heatStep * s - 2}" height="${a.heatStep * s - 2}" rx="3" fill="${fill}"/>`;
  }
  g += `<rect x="${X(-W / 2)}" y="${Y(-D / 2)}" width="${W * s}" height="${D * s}" fill="#fafafa" stroke="#0a0a0a" stroke-width="2"/>`;
  for (const e of spec.elements) {
    if (["platform", "spotlight", "hanging_sign", "chair"].includes(e.type)) continue;
    const b = footprintAabb(e);
    g += `<rect x="${X(b.x0)}" y="${Y(b.z0)}" width="${(b.x1 - b.x0) * s}" height="${(b.z1 - b.z0) * s}" fill="#bdbdbd" stroke="#555" stroke-width="0.8"/>`;
  }
  g += `<text x="${X(0)}" y="${VH - 12}" font-size="13" text-anchor="middle" fill="#555">⬇ ${tr(lang, "الممر الرئيسي", "Main aisle")}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" width="100%" font-family="IBM Plex Sans Arabic, Tahoma, sans-serif">${g}</svg>`;
}

/**
 * يفصل العناصر الأرضية المتداخلة: بيزق العنصر الأصغر (أو اللي مش حائط) بأقل مسافة
 * على محور X أو Z، جوه حدود البوث. بيرجّع التصميم المعدّل وأسماء العناصر اللي اتحركت.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function autoFixOverlaps(spec: BoothSpec, lang: Lang = "ar"): { spec: BoothSpec; moved: string[] } {
  const { width: W, depth: D } = spec.footprint;
  const els = spec.elements.map((e) => ({ ...e }));
  const moved = new Set<string>();
  const isFloor = (e: BoothElement) => FLOOR_TYPES.has(e.type) && e.y < 0.3;
  const skipPair = (a: BoothElement, b: BoothElement) =>
    (a.type === "chair" && b.type === "table") || (a.type === "table" && b.type === "chair") || (a.type === "chair" && b.type === "chair") || (a.type === "wall" && b.type === "wall");
  const collisions = (m: BoothElement, x: number, z: number) => {
    const M = footprintAabb({ ...m, x, z });
    let n = 0;
    for (const o of els) {
      if (o === m || !isFloor(o) || skipPair(o, m)) continue;
      const O = footprintAabb(o);
      if (Math.min(M.x1, O.x1) - Math.max(M.x0, O.x0) > 0.05 && Math.min(M.z1, O.z1) - Math.max(M.z0, O.z0) > 0.05 && Math.min(m.y + m.height, o.y + o.height) - Math.max(m.y, o.y) > 0.05) n++;
    }
    return n;
  };
  // يحاول يزق «mover» بعيد عن «fixed» لأقرب مكان فاضي جوه الحدود
  const push = (fixed: BoothElement, mover: BoothElement) => {
    const A = footprintAabb(fixed),
      B = footprintAabb(mover);
    const hx = (B.x1 - B.x0) / 2,
      hz = (B.z1 - B.z0) / 2;
    const gap = 0.05;
    const opts = [
      { x: A.x1 + hx + gap, z: mover.z },
      { x: A.x0 - hx - gap, z: mover.z },
      { x: mover.x, z: A.z1 + hz + gap },
      { x: mover.x, z: A.z0 - hz - gap },
    ]
      .filter((p) => p.x - hx >= -W / 2 - 1e-6 && p.x + hx <= W / 2 + 1e-6 && p.z - hz >= -D / 2 - 1e-6 && p.z + hz <= D / 2 + 1e-6)
      .map((p) => ({ ...p, hits: collisions(mover, p.x, p.z) }))
      // الأفضل: مكان فاضي من كل العناصر، وبعدين الأقرب
      .sort((p, q) => p.hits - q.hits || Math.hypot(p.x - mover.x, p.z - mover.z) - Math.hypot(q.x - mover.x, q.z - mover.z));
    if (!opts.length) return false;
    mover.x = Math.round(opts[0].x * 100) / 100;
    mover.z = Math.round(opts[0].z * 100) / 100;
    moved.add(mover.label);
    return true;
  };
  for (let iter = 0; iter < 30; iter++) {
    let any = false;
    for (let i = 0; i < els.length; i++)
      for (let j = i + 1; j < els.length; j++) {
        const a = els[i],
          b = els[j];
        if (!isFloor(a) || !isFloor(b) || skipPair(a, b)) continue;
        const A = footprintAabb(a),
          B = footprintAabb(b);
        const ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0);
        const oz = Math.min(A.z1, B.z1) - Math.max(A.z0, B.z0);
        const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        if (ox <= 0.05 || oz <= 0.05 || oy <= 0.05) continue;
        // الأصغر يتحرك الأول، والحوائط ثابتة
        const [big, small] = a.type === "wall" || (b.type !== "wall" && a.width * a.depth >= b.width * b.depth) ? [a, b] : [b, a];
        if (small.type === "wall") continue;
        if (push(big, small) || (big.type !== "wall" && push(small, big))) any = true;
      }
    if (!any) break;
  }
  return { spec: { ...spec, elements: els }, moved: [...moved] };
}

/** أقرب مكان فاضي لعنصر جديد (بحث على شبكة 25 سم من نص البوث) */
export function findFreeSpot(spec: BoothSpec, el: BoothElement): { x: number; z: number } {
  const { width: W, depth: D } = spec.footprint;
  const others = spec.elements.filter((o) => o.type !== "platform" && o.type !== "spotlight" && o.type !== "hanging_sign");
  const hits = (x: number, z: number) => {
    const M = footprintAabb({ ...el, x, z });
    if (M.x0 < -W / 2 || M.x1 > W / 2 || M.z0 < -D / 2 || M.z1 > D / 2) return true;
    return others.some((o) => {
      const O = footprintAabb(o);
      return Math.min(M.x1, O.x1) - Math.max(M.x0, O.x0) > -0.3 && Math.min(M.z1, O.z1) - Math.max(M.z0, O.z0) > -0.3 && Math.min(el.y + el.height, o.y + o.height) - Math.max(el.y, o.y) > 0;
    });
  };
  const cands: { x: number; z: number; d: number }[] = [];
  for (let x = -W / 2; x <= W / 2; x += 0.25) for (let z = -D / 2; z <= D / 2; z += 0.25) cands.push({ x, z, d: Math.hypot(x, z - D * 0.1) });
  cands.sort((a, b) => a.d - b.d);
  const ok = cands.find((c) => !hits(c.x, c.z));
  return ok ? { x: Math.round(ok.x * 100) / 100, z: Math.round(ok.z * 100) / 100 } : { x: 0, z: 0 };
}
