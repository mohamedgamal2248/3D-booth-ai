import type { BoothElement, BoothSpec } from "./schema";

/**
 * يحسب مكان اسم الشركة على الحائط (كنسبة من عرض/ارتفاع الجرافيك، من أعلى)
 * بحيث يقع في أكبر مساحة غير مغطاة بعناصر أمامه (غرفة تخزين، شاشات، لايت بوكس).
 */
export function wallTextAnchor(wall: BoothElement, spec: BoothSpec): { cx: number; cy: number; maxW: number } {
  const a = (wall.rotationY * Math.PI) / 180;
  const c = Math.cos(a),
    s = Math.sin(a);
  const half = wall.width / 2;
  // تحويل نقطة من العالم لمحور الحائط المحلي X
  const toLocal = (x: number, z: number) => ({ lx: (x - wall.x) * c - (z - wall.z) * s, lz: (x - wall.x) * s + (z - wall.z) * c });

  const blocks: { from: number; to: number; y0: number; y1: number }[] = [];
  for (const e of spec.elements) {
    if (e === wall || !["storage_room", "screen", "lightbox", "shelf", "totem", "column"].includes(e.type)) continue;
    const { lx, lz } = toLocal(e.x, e.z);
    // لازم يكون قدام الوش الأمامي للحائط وقريب منه
    if (lz < 0 || lz > Math.max(e.width, e.depth) + 0.6) continue;
    const ea = ((e.rotationY - wall.rotationY) * Math.PI) / 180;
    const ext = (Math.abs(Math.cos(ea)) * e.width + Math.abs(Math.sin(ea)) * e.depth) / 2;
    blocks.push({ from: lx - ext, to: lx + ext, y0: e.y - wall.y, y1: e.y - wall.y + e.height });
  }

  // المنطقة الرأسية: فوق الشاشات وتحت الهيدر لو الحائط عالي كفاية
  const screensTop = Math.max(0, ...blocks.filter((b) => b.y1 < wall.height - 0.3).map((b) => b.y1));
  const topLimit = wall.height - 0.5;
  let yCenter = wall.height * 0.55;
  let tallBlocks = blocks;
  if (topLimit - screensTop >= 0.7) {
    yCenter = (screensTop + 0.05 + topLimit) / 2;
    tallBlocks = blocks.filter((b) => b.y1 > yCenter - 0.2);
  }

  // أكبر مسافة أفقية فاضية (بعد الشريط الزخرفي في أول 31% من العرض)
  const start = -half + wall.width * 0.31;
  const occ = tallBlocks.map((b) => [Math.max(start, b.from), Math.min(half, b.to)] as [number, number]).filter(([f, t]) => t > f).sort((x, y) => x[0] - y[0]);
  let best: [number, number] = [start, half];
  let bestLen = -1;
  let cur = start;
  for (const [f, t] of [...occ, [half, half] as [number, number]]) {
    if (f - cur > bestLen) {
      bestLen = f - cur;
      best = [cur, f];
    }
    cur = Math.max(cur, t);
  }
  if (bestLen < 0.6) best = [start, half];
  const cxM = (best[0] + best[1]) / 2;
  return {
    cx: (cxM + half) / wall.width,
    cy: 1 - yCenter / wall.height,
    maxW: Math.max(0.2, Math.min(0.6, ((best[1] - best[0]) * 0.92) / wall.width)),
  };
}
