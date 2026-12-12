"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";

const KEY = "booth-ai:tour-done";

export const TOUR_STEPS: { pane: "chat" | "design" | "brief"; title: string; text: string }[] = [
  { pane: "chat", title: "1 · احكي للمساعد", text: "اكتب مواصفات شركتك والبوث بالكلام العادي، أو حط رابط موقعك. المساعد بيملا البيانات لوحده." },
  { pane: "brief", title: "2 · راجع البيانات", text: "كل الحقول هنا قابلة للتعديل. ابدأ من قالب جاهز، واختار المستوى: اقتصادي أو متوازن أو فاخر." },
  { pane: "design", title: "3 · ابني وعدّل", text: "دوس «ابني البوث». اضغط على أي عنصر وبعدين اسحبه لمكانه، وجرّب «جولة» عشان تمشي جوه البوث." },
  { pane: "design", title: "4 · حلّل وصدّر", text: "تبويب التحليل بيقيّم التصميم. ومن الملفات تنزّل ملفات التصنيع والطباعة وملف العرض PDF، أو تبعت رابط مراجعة للعميل." },
];

export function Tour({ onStep }: { onStep: (pane: "chat" | "design" | "brief" | null) => void }) {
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
    <div className="tour" role="dialog" aria-live="polite" aria-label="جولة تعريفية">
      <div className="tour-head">
        <b>{s.title}</b>
        <button className="icon-btn" onClick={done} aria-label="تخطي الجولة">
          <Icon name="x" size={14} />
        </button>
      </div>
      <p>{s.text}</p>
      <div className="tour-foot">
        <span className="tour-dots">
          {TOUR_STEPS.map((_, i) => (
            <i key={i} className={i === step ? "on" : ""} />
          ))}
        </span>
        {step > 0 && (
          <button className="btn ghost sm" onClick={() => setStep(step - 1)}>
            السابق
          </button>
        )}
        <button className="btn primary sm" onClick={() => (step < TOUR_STEPS.length - 1 ? setStep(step + 1) : done())}>
          {step < TOUR_STEPS.length - 1 ? "التالي" : "يلا نبدأ"}
        </button>
      </div>
    </div>
  );
}
