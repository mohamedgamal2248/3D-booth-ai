import * as THREE from "three";
import { drawQr, type QrMatrix } from "../qr";

export interface BrandAssets {
  companyName: string;
  tagline: string;
  logo?: HTMLImageElement | null;
  /** كود QR يتطبع على الكاونتر / التوتم (من تبويب المعرض) */
  qrCounter?: QrMatrix | null;
  qrTotem?: QrMatrix | null;
}

const cache = new Map<string, THREE.Texture>();

export function clearTextureCache() {
  cache.forEach((t) => t.dispose());
  cache.clear();
}

function lum(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255,
    g = (n >> 8) & 255,
    b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
export const contrastText = (bg: string) => (lum(bg) > 0.6 ? "#111318" : "#ffffff");

/** يرسم جرافيك (خلفية بالألوان + اسم الشركة + الشعار) على Canvas */
export function drawGraphic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: { bg: string; primary: string; accent: string; text: string; sub?: string; logo?: HTMLImageElement | null; variant?: "wall" | "band" | "panel"; anchor?: { cx: number; cy: number; maxW: number }; qr?: QrMatrix | null },
) {
  const { bg, primary, accent, text, sub, logo, variant = "wall", anchor, qr } = opts;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (variant === "wall") {
    // شرائط زخرفية بألوان الهوية
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(w * 0.28, h);
    ctx.lineTo(w * 0.12, 0);
    ctx.lineTo(0, 0);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(w * 0.28, h);
    ctx.lineTo(w * 0.31, h);
    ctx.lineTo(w * 0.15, 0);
    ctx.lineTo(w * 0.12, 0);
    ctx.fill();
    ctx.restore();
  } else if (variant === "panel") {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, bg);
    g.addColorStop(1, primary);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  const fg = variant === "panel" ? contrastText(primary) : contrastText(bg);
  const qrBand = !!qr && variant === "band";
  const cx = variant === "wall" ? w * (anchor?.cx ?? 0.62) : qrBand ? (w - h) / 2 : w / 2;
  let y = variant === "wall" && anchor ? h * anchor.cy : h / 2;
  if (logo && logo.width > 0) {
    const maxH = variant === "band" ? h * 0.7 : Math.min(h * 0.32, w * 0.25);
    const ratio = logo.width / logo.height;
    const lh = Math.min(maxH, (w * 0.5) / ratio);
    const lw = lh * ratio;
    if (variant === "band") {
      ctx.drawImage(logo, w * 0.04, (h - lh) / 2, lw, lh);
    } else {
      const ty = y;
      ctx.drawImage(logo, cx - lw / 2, ty - lh * 0.55, lw, lh);
      y = ty + lh * 0.6;
    }
  }
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const maxW = variant === "wall" ? w * (anchor?.maxW ?? 0.6) : qrBand ? Math.max(w * 0.3, (w - h * 1.1) * 0.86) : w * 0.88;
  let size = variant === "band" ? h * 0.5 : Math.min(h * 0.14, w * 0.12);
  ctx.font = `800 ${size}px "Segoe UI", Tahoma, Arial, sans-serif`;
  while (ctx.measureText(text).width > maxW && size > 8) {
    size *= 0.92;
    ctx.font = `800 ${size}px "Segoe UI", Tahoma, Arial, sans-serif`;
  }
  ctx.fillText(text, cx, y);
  if (sub && variant !== "band") {
    let s2 = size * 0.38;
    ctx.font = `500 ${s2}px "Segoe UI", Tahoma, Arial, sans-serif`;
    while (ctx.measureText(sub).width > maxW && s2 > 6) {
      s2 *= 0.92;
      ctx.font = `500 ${s2}px "Segoe UI", Tahoma, Arial, sans-serif`;
    }
    ctx.globalAlpha = 0.85;
    ctx.fillText(sub, cx, y + size * 0.85);
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent;
    ctx.fillRect(cx - size * 0.8, y + size * 0.5, size * 1.6, Math.max(2, size * 0.05));
  }
  if (qr) {
    if (variant === "band") {
      const q = h * 0.78;
      drawQr(ctx, qr, w - q - h * 0.11, (h - q) / 2, q);
    } else {
      const q = Math.min(w * 0.62, h * 0.24);
      drawQr(ctx, qr, (w - q) / 2, h - q - h * 0.05, q);
    }
  }
}

export function graphicTexture(
  key: string,
  widthM: number,
  heightM: number,
  opts: Parameters<typeof drawGraphic>[3],
): THREE.Texture {
  const k = `${key}|${widthM}|${heightM}|${JSON.stringify({ ...opts, logo: opts.logo ? opts.logo.src.length : 0, qr: opts.qr ? opts.qr.rows.map((r) => r.map((b) => (b ? 1 : 0)).join("")).join("") : 0 })}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const ppm = 256; // بكسل لكل متر
  const w = Math.max(64, Math.min(4096, Math.round(widthM * ppm)));
  const h = Math.max(32, Math.min(4096, Math.round(heightM * ppm)));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  drawGraphic(c.getContext("2d")!, w, h, opts);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.set(k, tex);
  return tex;
}

export function screenTexture(primary: string, accent: string, text: string): THREE.Texture {
  const k = `screen|${primary}|${accent}|${text}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 288;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 512, 288);
  g.addColorStop(0, primary);
  g.addColorStop(1, accent);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 288);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(80 + i * 80, 230 - (i % 2) * 40, 60, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#fff";
  ctx.font = '800 44px "Segoe UI", Tahoma, Arial, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 130, 470);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(k, tex);
  return tex;
}

/** خامة أرضية (موكيت/باركيه/فينيل) إجرائية */
export function floorTexture(material: string, color: string, w: number, d: number): THREE.Texture {
  const k = `floor|${material}|${color}|${w}|${d}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 512, 512);
  if (material === "laminate_wood") {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = `rgba(0,0,0,${0.03 + (i % 3) * 0.03})`;
      ctx.fillRect(0, i * 64, 512, 62);
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.fillRect(0, i * 64 + 62, 512, 2);
      ctx.fillRect(((i * 197) % 512) | 0, i * 64, 2, 64);
    }
  } else if (material === "vinyl_floor") {
    ctx.strokeStyle = "rgba(0,0,0,0.12)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  } else {
    const img = ctx.getImageData(0, 0, 512, 512);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 28;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const rep = material === "laminate_wood" ? 0.5 : 0.7;
  tex.repeat.set(w * rep, d * rep);
  tex.anisotropy = 8;
  cache.set(k, tex);
  return tex;
}
