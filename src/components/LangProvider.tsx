"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { browserLang, dirOf, isLang, LS_LANG, tr, type Lang } from "@/lib/i18n";

interface LangCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** t("عربي", "English") */
  t: (ar: string, en: string) => string;
  dir: "rtl" | "ltr";
}

const Ctx = createContext<LangCtx>({ lang: "ar", setLang: () => {}, t: (ar) => ar, dir: "rtl" });

function initialLang(): Lang {
  if (typeof window === "undefined") return "ar";
  try {
    const saved = localStorage.getItem(LS_LANG);
    if (isLang(saved)) return saved;
  } catch {}
  return browserLang();
}

export function LangProvider({ children }: { children: React.ReactNode }) {
  // السيرفر بيرندر عربي؛ في المتصفح السكربت اللي في layout بيخفي الصفحة لحد ما اللغة الصح تتطبق
  const [lang, setLangState] = useState<Lang>("ar");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setLangState(initialLang());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const html = document.documentElement;
    html.lang = lang;
    html.dir = dirOf(lang);
    html.classList.remove("lang-pending");
    const game = location.pathname.startsWith("/game");
    document.title = game
      ? tr(lang, "سباق الشارات — لعبة المعرض", "Badge Rush — Exhibition Game")
      : tr(lang, "Booth AI — استوديو تصميم بوثات المعارض", "Booth AI — Exhibition Booth Design Studio");
  }, [lang, ready]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(LS_LANG, l);
    } catch {}
  }, []);

  const t = useCallback((ar: string, en: string) => tr(lang, ar, en), [lang]);

  return <Ctx.Provider value={{ lang, setLang, t, dir: dirOf(lang) }}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);
