/** صورة data: آمنة: نوع صورة معروف + base64 صريح بس (بدون أي علامات تنصيص أو مسافات) */
const SAFE_IMG = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/;

export function isSafeImageDataUrl(v: unknown, maxLen = 3_000_000): v is string {
  return typeof v === "string" && v.length <= maxLen && SAFE_IMG.test(v);
}
