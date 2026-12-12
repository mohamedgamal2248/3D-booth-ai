import type { BoothInput, GenerationResult } from "./schema";

/** رابط مشاركة: المشروع مضغوط (gzip) داخل الـ hash، بدون سيرفر */

export interface SharedProject {
  input: BoothInput;
  result: GenerationResult;
  review?: unknown;
}

function toB64Url(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64Url(s: string) {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

const MAX_DECODED = 3_000_000; // حماية من ملف مضغوط بيتفك لحجم ضخم (gzip bomb)

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, max = Infinity) {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new Error("too large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

export async function encodeProject(p: SharedProject): Promise<string> {
  const json = JSON.stringify({ v: 1, input: p.input, result: { ...p.result, research: p.result.research.slice(0, 8) }, review: p.review });
  const gz = await pipe(new TextEncoder().encode(json), new CompressionStream("gzip"));
  return toB64Url(gz);
}

export async function decodeProject(hash: string): Promise<SharedProject | null> {
  try {
    if (hash.length > 400_000) return null;
    const bytes = await pipe(fromB64Url(hash), new DecompressionStream("gzip"), MAX_DECODED);
    const j = JSON.parse(new TextDecoder().decode(bytes));
    if (!j?.input || !j?.result?.spec?.elements) return null;
    return { input: j.input, result: j.result, review: j.review };
  } catch {
    return null;
  }
}
