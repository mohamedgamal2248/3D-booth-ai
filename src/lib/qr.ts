import QRCode from "qrcode";
import type { Touchpoint } from "./event";
import { tr, type Lang } from "./i18n";

/* ------------------------------------------------------------------ */
/*  أكواد QR لنقاط التفاعل في البوث. كل نقطة بكود مستقل + وسوم UTM      */
/*  عشان أداة التحليلات بتاعة الشركة (Google Analytics مثلاً) تعرف      */
/*  أنهي مكان في البوث جاب الزيارة. مفيش أي خدمة أو قاعدة بيانات هنا.    */
/* ------------------------------------------------------------------ */

export interface QrMatrix {
  size: number;
  /** صفوف من الخلايا: true = مربع أسود */
  rows: boolean[][];
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w؀-ۿ]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "booth";

/** يبني الرابط/النص اللي هيتحط في الكود، أو null لو القيمة ناقصة أو مش آمنة */
export function touchpointTarget(tp: Touchpoint, ctx: { companyName: string; eventName: string; lang: Lang }): string | null {
  const v = tp.value.trim();
  if (!v) return null;
  const campaign = slug(ctx.eventName || ctx.companyName);
  const hello = tr(ctx.lang, `أهلاً، زرت البوث بتاعكم${ctx.eventName ? ` في ${ctx.eventName}` : ""} — ${tp.label}`, `Hi, I visited your booth${ctx.eventName ? ` at ${ctx.eventName}` : ""} — ${tp.label}`);
  switch (tp.kind) {
    case "url": {
      let u: URL;
      try {
        u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
      } catch {
        return null;
      }
      if (u.protocol !== "https:" && u.protocol !== "http:") return null;
      if (tp.utm) {
        u.searchParams.set("utm_source", "booth");
        u.searchParams.set("utm_medium", "qr");
        u.searchParams.set("utm_campaign", campaign);
        u.searchParams.set("utm_content", tp.id);
      }
      return u.toString();
    }
    case "whatsapp": {
      const d = v.replace(/\D/g, "");
      if (d.length < 8 || d.length > 15) return null;
      return `https://wa.me/${d}?text=${encodeURIComponent(hello)}`;
    }
    case "email": {
      if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(v)) return null;
      return `mailto:${v}?subject=${encodeURIComponent(hello)}`;
    }
    case "vcard": {
      const phone = v.replace(/[^\d+]/g, "");
      if (phone.replace(/\D/g, "").length < 6) return null;
      const esc = (s: string) => s.replace(/[\\;,]/g, (m) => `\\${m}`).replace(/[\r\n]+/g, " ");
      return ["BEGIN:VCARD", "VERSION:3.0", `FN:${esc(ctx.companyName)}`, `ORG:${esc(ctx.companyName)}`, `TEL;TYPE=WORK:${phone}`, `NOTE:${esc(tp.label)}`, "END:VCARD"].join("\n");
    }
  }
}

/** مصفوفة الكود (تصحيح أخطاء M = 15%) */
export function qrMatrix(text: string): QrMatrix | null {
  try {
    const q = QRCode.create(text, { errorCorrectionLevel: "M" });
    const n = q.modules.size;
    const rows: boolean[][] = [];
    for (let y = 0; y < n; y++) {
      const r: boolean[] = [];
      for (let x = 0; x < n; x++) r.push(!!q.modules.get(y, x));
      rows.push(r);
    }
    return { size: n, rows };
  } catch {
    return null;
  }
}

/** يرسم الكود على Canvas جوه مربع (x,y,size) بهامش أبيض */
export function drawQr(ctx: CanvasRenderingContext2D, m: QrMatrix, x: number, y: number, size: number) {
  const quiet = 2;
  const cell = size / (m.size + quiet * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = "#000000";
  for (let r = 0; r < m.size; r++)
    for (let c = 0; c < m.size; c++) if (m.rows[r][c]) ctx.fillRect(x + (c + quiet) * cell, y + (r + quiet) * cell, Math.ceil(cell), Math.ceil(cell));
}

const escXml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** ملف SVG للطباعة: الكود + عنوان تحته. sizeMm = عرض الكود بالمليمتر */
export function qrSvg(m: QrMatrix, opts: { title?: string; sub?: string; sizeMm?: number; color?: string } = {}): string {
  const quiet = 4;
  const n = m.size + quiet * 2;
  const sizeMm = opts.sizeMm ?? 80;
  const textH = opts.title ? 14 : 0;
  let d = "";
  for (let r = 0; r < m.size; r++)
    for (let c = 0; c < m.size; c++) if (m.rows[r][c]) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  const hMm = sizeMm * ((n + textH) / n);
  const title = opts.title ? `<text x="${n / 2}" y="${n + 5}" font-size="4.2" font-weight="700" text-anchor="middle" fill="${opts.color ?? "#000"}">${escXml(opts.title)}</text>` : "";
  const sub = opts.sub ? `<text x="${n / 2}" y="${n + 10.5}" font-size="2.8" text-anchor="middle" fill="#555">${escXml(opts.sub)}</text>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${sizeMm}mm" height="${hMm.toFixed(1)}mm" viewBox="0 0 ${n} ${n + textH}" font-family="IBM Plex Sans Arabic, Tahoma, Arial, sans-serif" shape-rendering="crispEdges"><rect width="${n}" height="${n + textH}" fill="#fff"/><path d="${d}" fill="#000"/>${title}${sub}</svg>`;
}

/** أقل مقاس طباعة مقترح (سم) حسب مسافة المسح: القاعدة الشائعة = المسافة ÷ 10 */
export const minQrCm = (scanDistanceM: number) => Math.max(2, Math.round(scanDistanceM * 10));
