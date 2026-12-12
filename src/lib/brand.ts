/* ------------------------------------------------------------------ */
/*  استخراج هوية الشركة من صفحة موقعها: الاسم، الشعار، الألوان، اللوجو  */
/*  (دوال نقية بدون شبكة، عشان تتختبر لوحدها)                          */
/* ------------------------------------------------------------------ */

export interface BrandGuess {
  companyName: string;
  tagline: string;
  themeColor: string | null;
  /** روابط مرشّحة للّوجو بالترتيب (الأفضل أولاً) */
  logoCandidates: string[];
  stylesheets: string[];
}

export interface BrandColors {
  primary: string;
  secondary: string;
  accent: string;
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ")
    .trim();

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? "") : null;
}

function metaContent(html: string, keys: string[]): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const k = (attr(tag, "property") ?? attr(tag, "name") ?? attr(tag, "itemprop") ?? "").toLowerCase();
    if (keys.includes(k)) {
      const c = attr(tag, "content");
      if (c) return c;
    }
  }
  return null;
}

function abs(url: string, base: string): string | null {
  try {
    const u = new URL(url, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

/** اسم الشركة من العنوان: "Acme | Home" ← "Acme" */
function cleanTitle(title: string, host: string): string {
  const parts = title.split(/\s[|–—\-:·•]\s/).map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 1) return title.trim();
  const hostWord = host.replace(/^www\./, "").split(".")[0].toLowerCase();
  const byHost = parts.find((p) => p.toLowerCase().replace(/\s+/g, "").includes(hostWord));
  if (byHost) return byHost;
  // الجزء الأقصر غالباً هو اسم البراند
  return [...parts].sort((a, b) => a.length - b.length)[0];
}

export function parseBrandHtml(html: string, pageUrl: string): BrandGuess {
  const host = new URL(pageUrl).hostname;
  const head = html.slice(0, 400_000);
  const title = decode(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const siteName = metaContent(head, ["og:site_name", "application-name", "apple-mobile-web-app-title"]);
  let companyName = (siteName || cleanTitle(title, host) || host.replace(/^www\./, "").split(".")[0]).slice(0, 80);
  if (/^(home|الرئيسية|welcome)$/i.test(companyName)) companyName = host.replace(/^www\./, "").split(".")[0];
  const desc = metaContent(head, ["og:description", "description", "twitter:description"]) ?? "";
  // أول جملة قصيرة من الوصف تنفع كـ Tagline
  let tagline = (desc.split(/(?<=[.!؟?])\s/)[0] ?? "").trim();
  if (tagline.length > 90) tagline = tagline.slice(0, 90).replace(/\s+\S*$/, "") + "…";
  const theme = metaContent(head, ["theme-color", "msapplication-tilecolor"]);
  const themeColor = theme ? normalizeColor(theme) : null;

  const scored: { url: string; score: number }[] = [];
  const push = (u: string | null, score: number) => {
    if (u && !scored.some((s) => s.url === u)) scored.push({ url: u, score });
  };
  // منطقة الهيدر: لوجو الشركة غالباً هناك، أما اللوجوهات التانية في الصفحة فغالباً لعملاء أو شركاء
  const bodyAt = Math.max(0, head.search(/<body\b/i));
  const hEnd = head.search(/<\/header>|<\/nav>/i);
  const headerEnd = hEnd > bodyAt ? hEnd : bodyAt + 40_000;
  let otherImgs = 0;
  for (const m of head.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = attr(tag, "src") ?? attr(tag, "data-src");
    if (!src || (src.startsWith("data:") && src.length > 200_000)) continue;
    const hay = `${attr(tag, "class") ?? ""} ${attr(tag, "id") ?? ""} ${attr(tag, "alt") ?? ""} ${src}`.toLowerCase();
    if (!/logo|brand|شعار|لوجو/.test(hay)) continue;
    const inHeader = (m.index ?? 0) < headerEnd;
    if (!inHeader && otherImgs++ > 0) continue;
    push(src.startsWith("data:") ? src : abs(src, pageUrl), (inHeader ? 100 : 50) + (/\.svg(\?|$)/i.test(src) ? 2 : 0));
  }
  // SVG لوجو داخل الصفحة
  for (const tag of head.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = (attr(tag, "rel") ?? "").toLowerCase();
    const href = attr(tag, "href");
    if (!href) continue;
    if (rel.includes("apple-touch-icon")) push(abs(href, pageUrl), 70);
    else if (rel.includes("icon")) {
      const sizes = parseInt((attr(tag, "sizes") ?? "0").split("x")[0]) || 0;
      push(abs(href, pageUrl), /\.svg(\?|$)/i.test(href) ? 65 : sizes >= 128 ? 60 : 30);
    }
  }
  // لوجو SVG مرسوم جوه الصفحة (شائع في الهيدر)
  for (const m of head.matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/gi)) {
    const attrs = m[1];
    if (!/logo|brand|mark/i.test(attrs) || /arrow|chevron|icon-/i.test(attrs) || m[0].length > 60_000 || /<script|\son\w+\s*=/i.test(m[0])) continue;
    let svg = /xmlns=/.test(attrs) ? m[0] : m[0].replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    svg = svg.replace(/currentColor/g, "#111111");
    if (!/\sfill=/.test(attrs)) svg = svg.replace(/^<svg/i, '<svg fill="#111111"');
    const b64 = typeof Buffer !== "undefined" ? Buffer.from(svg).toString("base64") : btoa(unescape(encodeURIComponent(svg)));
    push(`data:image/svg+xml;base64,${b64}`, (m.index ?? 0) < headerEnd ? 98 : 55);
    break;
  }
  const og = metaContent(head, ["og:logo", "logo"]);
  if (og) push(abs(og, pageUrl), 95);
  const ogImg = metaContent(head, ["og:image", "twitter:image"]);
  if (ogImg) push(abs(ogImg, pageUrl), 20);
  push(abs("/favicon.ico", pageUrl), 5);

  const stylesheets: string[] = [];
  for (const tag of head.match(/<link\b[^>]*>/gi) ?? []) {
    if (/stylesheet/i.test(attr(tag, "rel") ?? "")) {
      const u = abs(attr(tag, "href") ?? "", pageUrl);
      if (u) stylesheets.push(u);
    }
  }

  return {
    companyName,
    tagline,
    themeColor,
    logoCandidates: scored.sort((a, b) => b.score - a.score).map((s) => s.url),
    stylesheets: stylesheets.slice(0, 3),
  };
}

/* ---------------------------- الألوان ---------------------------- */

export function normalizeColor(c: string): string | null {
  c = c.trim().toLowerCase();
  let m = c.match(/^#([0-9a-f]{3})$/);
  if (m) return "#" + m[1].split("").map((x) => x + x).join("");
  m = c.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);
  if (m) return "#" + m[1];
  m = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
  if (m) return "#" + [m[1], m[2], m[3]].map((v) => Math.min(255, +v).toString(16).padStart(2, "0")).join("");
  return null;
}

function hsl(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

const hueDist = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/**
 * يختار 3 ألوان للهوية من كل الألوان الموجودة في CSS:
 * primary = أكتر لون مُشبَع متكرر (أو theme-color)، accent = لون مُشبَع بدرجة مختلفة،
 * secondary = لون فاتح/محايد للخلفيات.
 */
export function pickBrandColors(css: string, themeColor: string | null): BrandColors | null {
  const counts = new Map<string, number>();
  const add = (hex: string | null, w = 1) => hex && counts.set(hex, (counts.get(hex) ?? 0) + w);
  for (const m of css.matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\([^)]+\)/g)) add(normalizeColor(m[0]));
  // متغيرات CSS بأسماء زي --primary و --brand لها وزن أكبر
  for (const m of css.matchAll(/--[\w-]*(primary|brand|main|accent|secondary)[\w-]*\s*:\s*(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\))/gi)) add(normalizeColor(m[2]), 25);
  if (themeColor) add(themeColor, 40);
  if (!counts.size) return null;

  const all = [...counts.entries()].map(([hex, n]) => ({ hex, n, ...hsl(hex) }));
  const vivid = all.filter((c) => c.s > 0.28 && c.l > 0.12 && c.l < 0.82).sort((a, b) => b.n - a.n);
  const dark = all.filter((c) => c.l < 0.25).sort((a, b) => b.n - a.n);
  const light = all.filter((c) => c.l > 0.9 && c.l < 1).sort((a, b) => b.n - a.n);

  const primary = vivid[0]?.hex ?? (themeColor && hsl(themeColor).l < 0.9 ? themeColor : dark[0]?.hex ?? "#111111");
  const ph = hsl(primary).h;
  const accent = vivid.find((c) => c.hex !== primary && hueDist(c.h, ph) > 35)?.hex ?? (dark[0] && dark[0].hex !== primary ? dark[0].hex : vivid[1]?.hex ?? "#8a8a8a");
  const secondary = light[0]?.hex ?? "#f5f5f5";
  return { primary, secondary, accent };
}

/** يستخرج كل CSS المضمّن في الصفحة (style tags + style attributes) */
export function inlineCss(html: string): string {
  const blocks = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
  const attrs = [...html.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)].map((m) => m[1]);
  // ألوان الـ SVG المضمّن (غالباً اللوجو)
  const fills = [...html.matchAll(/\s(?:fill|stroke|stop-color)\s*=\s*"(#[0-9a-fA-F]{3,6})"/gi)].map((m) => m[1]);
  return [...blocks, ...attrs, ...fills].join("\n").slice(0, 600_000);
}

/** يلاقي رابط موقع في نص (للشات) */
export function findUrl(text: string): string | null {
  const m = text.match(/\bhttps?:\/\/[^\s<>"']+/i) ?? text.match(/\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|ai|sa|ae|eg|qa|kw|om|bh|jo|ma|dz|tn|app|dev|tech|store|me)(?:\/[^\s<>"']*)?/i);
  if (!m) return null;
  const u = m[0].replace(/[.,،)]+$/, "");
  return /^https?:/i.test(u) ? u : `https://${u}`;
}
