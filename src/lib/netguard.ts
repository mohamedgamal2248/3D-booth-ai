import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { tr, type Lang } from "./i18n";

/* حماية السيرفر من طلبات لعناوين داخلية (SSRF) لما الرابط جاي من المستخدم */

export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const g = expandV6(ip);
  if (!g) return true; // صيغة غريبة = نرفض احتياطياً
  const allZero = (n: number) => g.slice(0, n).every((x) => x === 0);
  const v4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  if (allZero(8)) return true; // ::
  if (allZero(7) && g[7] === 1) return true; // ::1
  // عناوين IPv4 مضمّنة: ::ffff:a.b.c.d و ::a.b.c.d و 64:ff9b::/96 و ::ffff:0:a.b.c.d
  if (allZero(5) && g[5] === 0xffff) return isPrivateIp(v4(g[6], g[7]));
  if (allZero(6)) return isPrivateIp(v4(g[6], g[7]));
  if (allZero(4) && g[4] === 0xffff && g[5] === 0) return isPrivateIp(v4(g[6], g[7]));
  if (g[0] === 0x64 && g[1] === 0xff9b) return true;
  if (g[0] === 0x2002) return isPrivateIp(v4(g[1], g[2])); // 6to4
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo
  if (g[0] === 0x2001 && g[1] === 0xdb8) return true; // توثيق
  const first = g[0];
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00 || (first & 0xffc0) === 0xfec0;
}

/** يحوّل IPv6 لـ 8 أرقام 16-bit (يدعم :: والصيغة المنقّطة في الآخر) */
function expandV6(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  const m = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (m) {
    const p = m[2].split(".").map(Number);
    if (p.some((n) => n > 255)) return null;
    s = `${m[1]}${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const part = (x: string) => (x ? x.split(":") : []);
  const head = part(halves[0]);
  const tail = halves.length === 2 ? part(halves[1]) : [];
  const fill = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : fill < 1) return null;
  const all = [...head, ...Array(halves.length === 2 ? fill : 0).fill("0"), ...tail];
  if (all.length !== 8 || all.some((h) => !/^[0-9a-f]{1,4}$/.test(h))) return null;
  return all.map((h) => parseInt(h, 16));
}

export async function assertPublicUrl(u: URL, opts: { httpsOnly?: boolean; lang?: Lang } = {}) {
  const L = (ar: string, en: string) => tr(opts.lang, ar, en);
  if (opts.httpsOnly ? u.protocol !== "https:" : u.protocol !== "https:" && u.protocol !== "http:") throw new Error(opts.httpsOnly ? L("الرابط لازم يبدأ بـ https://", "The URL must start with https://") : L("الرابط لازم يبدأ بـ http أو https", "The URL must start with http or https"));
  if (u.username || u.password) throw new Error(L("رابط غير مسموح", "URL not allowed"));
  if (u.port && !["80", "443"].includes(u.port)) throw new Error(L("رابط غير مسموح (المنفذ)", "URL not allowed (port)"));
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i.test(host)) throw new Error(L("رابط غير مسموح", "URL not allowed"));
  const addrs = isIP(host)
    ? [{ address: host }]
    : await lookup(host, { all: true }).catch(() => {
        throw new Error(L("الموقع مش موجود أو مش متاح", "The site does not exist or is unreachable"));
      });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error(L("رابط غير مسموح (عنوان داخلي)", "URL not allowed (internal address)"));
}
