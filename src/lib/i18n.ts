/* اللغة: عربي (RTL) أو إنجليزي (LTR). الدوال هنا بدون React عشان تشتغل في السيرفر والمكتبات. */

export const LANGS = ["ar", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const LS_LANG = "booth-ai:lang";

/** نص باللغتين: tr(lang, "عربي", "English") */
export const tr = (lang: Lang | undefined, ar: string, en: string) => (lang === "en" ? en : ar);

export const isLang = (v: unknown): v is Lang => v === "ar" || v === "en";

/** لغة المتصفح/الجهاز: أي لغة عربية = ar، غير كده = en */
export function browserLang(): Lang {
  if (typeof navigator === "undefined") return "ar";
  const list = navigator.languages?.length ? navigator.languages : [navigator.language];
  return list.some((l) => /^ar\b/i.test(l || "")) ? "ar" : "en";
}

export const dirOf = (lang: Lang) => (lang === "ar" ? "rtl" : "ltr");
export const localeOf = (lang: Lang) => (lang === "ar" ? "ar-EG" : "en-US");
