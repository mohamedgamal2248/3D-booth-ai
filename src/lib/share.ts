import type { BoothInput, GenerationResult } from "./schema";

/** رابط مشاركة: المشروع مضغوط (gzip) داخل الـ hash، بدون سيرفر */

export interface SharedProject {
  input: BoothInput;
  result: GenerationResult;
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

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const res = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function encodeProject(p: SharedProject): Promise<string> {
  const json = JSON.stringify({ v: 1, input: p.input, result: { ...p.result, research: p.result.research.slice(0, 8) } });
  const gz = await pipe(new TextEncoder().encode(json), new CompressionStream("gzip"));
  return toB64Url(gz);
}

export async function decodeProject(hash: string): Promise<SharedProject | null> {
  try {
    const bytes = await pipe(fromB64Url(hash), new DecompressionStream("gzip"));
    const j = JSON.parse(new TextDecoder().decode(bytes));
    if (!j?.input || !j?.result?.spec?.elements) return null;
    return { input: j.input, result: j.result };
  } catch {
    return null;
  }
}
