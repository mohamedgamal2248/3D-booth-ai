import type { BoothElement } from "./schema";

/** نص الامتداد الأفقي للعنصر بعد الدوران (على X و Z العالميين) */
export function halfExtents(e: Pick<BoothElement, "width" | "depth" | "rotationY">) {
  const a = (e.rotationY * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  return { hx: (c * e.width + s * e.depth) / 2, hz: (s * e.width + c * e.depth) / 2 };
}

/** يرجّع مركز العنصر جوه حدود البوث بحيث العنصر كله يفضل جوه */
export function clampCenter(e: Pick<BoothElement, "width" | "depth" | "rotationY">, x: number, z: number, W: number, D: number) {
  const { hx, hz } = halfExtents(e);
  const mx = Math.max(0, W / 2 - hx);
  const mz = Math.max(0, D / 2 - hz);
  return { x: Math.min(mx, Math.max(-mx, x)), z: Math.min(mz, Math.max(-mz, z)) };
}
