"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";

const KEY = "booth-ai:tour-done";

export const TOUR_STEPS: { pane: "chat" | "design" | "brief"; title: string; text: string; titleEn: string; textEn: string }[] = [
  {
    pane: "chat",
    title: "1 · احكي للمساعد",
    text: "اكتب مواصفات شركتك والبوث بالكلام العادي، أو حط رابط موقعك. المساعد بيملا البيانات لوحده.",
    titleEn: "1 · Talk to the assistant",
    textEn: "Describe your company and booth in plain words, or paste your website. The assistant fills in the brief for you.",
  },
  {
    pane: "brief",
    title: "2 · راجع البيانات",
    text: "كل الحقول هنا قابلة للتعديل. ابدأ من قالب جاهز، واختار المستوى: اقتصادي أو متوازن أو فاخر.",
    titleEn: "2 · Review the brief",
    textEn: "Every field here is editable. Start from a template and pick a tier: economy, balanced or premium.",
  },
  {
    pane: "design",
    title: "3 · ابني وعدّل",
    text: "دوس «ابني البوث». اضغط على أي عنصر وبعدين اسحبه لمكانه، وجرّب «جولة» عشان تمشي جوه البوث.",
    titleEn: "3 · Build and edit",
    textEn: "Press “Build booth”. Click any element, then drag it into place — and try “Walk” to step inside the booth.",
  },
  {
    pane: "design",
    title: "4 · حلّل وصدّر",
    text: "تبويب التحليل بيقيّم التصميم. ومن الملفات تنزّل ملفات التصنيع والطباعة وملف العرض PDF، أو تبعت رابط مراجعة للعميل.",
    titleEn: "4 · Analyze and export",
    textEn: "The Analysis tab scores the design. From Files, download fabrication and print files and the PDF proposal, or send a review link to your client.",
  },
];

export function Tour({ onStep }: { onStep: (pane: "chat" | "design" | "brief" | null) => void }) {
  const { t, lang } = useLang();
  const [step, setStep] = useState<number | null>(null);
  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY) && !location.hash) setStep(0);
    } catch {}
  }, []);
  useEffect(() => onStep(step === null ? null : TOUR_STEPS[step].pane), [step, onStep]);
  if (step === null) return null;
  const done = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
    setStep(null);
  };
  const s = TOUR_STEPS[step];
  return (
    <div className="tour" role="dialog" aria-live="polite" aria-label={t("جولة تعريفية", "Quick tour")}>
      <div className="tour-head">
        <b>{lang === "en" ? s.titleEn : s.title}</b>
        <button className="icon-btn" onClick={done} aria-label={t("تخطي الجولة", "Skip tour")}>
          <Icon name="x" size={14} />
        </button>
      </div>
      <p>{lang === "en" ? s.textEn : s.text}</p>
      <div className="tour-foot">
        <span className="tour-dots">
          {TOUR_STEPS.map((_, i) => (
            <i key={i} className={i === step ? "on" : ""} />
          ))}
        </span>
        {step > 0 && (
          <button className="btn ghost sm" onClick={() => setStep(step - 1)}>
            {t("السابق", "Back")}
          </button>
        )}
        <button className="btn primary sm" onClick={() => (step < TOUR_STEPS.length - 1 ? setStep(step + 1) : done())}>
          {step < TOUR_STEPS.length - 1 ? t("التالي", "Next") : t("يلا نبدأ", "Let’s go")}
        </button>
      </div>
    </div>
  );
}
