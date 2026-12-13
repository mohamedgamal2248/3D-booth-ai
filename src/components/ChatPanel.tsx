"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  images?: string[];
  changed?: string[];
  error?: boolean;
}

const FIELD_LABELS: Record<string, [string, string]> = {
  companyName: ["اسم الشركة", "Company"],
  tagline: ["الشعار", "Tagline"],
  industry: ["المجال", "Industry"],
  colors: ["الألوان", "Colors"],
  width: ["العرض", "Width"],
  depth: ["العمق", "Depth"],
  height: ["الارتفاع", "Height"],
  boothType: ["نوع البوث", "Booth type"],
  style: ["الأسلوب", "Style"],
  features: ["المكونات", "Features"],
  screensCount: ["الشاشات", "Screens"],
  visitorsCapacity: ["الزوار", "Visitors"],
  country: ["الدولة", "Country"],
  city: ["المدينة", "City"],
  eventName: ["المعرض", "Event"],
  eventDays: ["الأيام", "Days"],
  budget: ["الميزانية", "Budget"],
  currency: ["العملة", "Currency"],
  notes: ["الملاحظات", "Notes"],
  tier: ["مستوى التشطيب", "Tier"],
};

const SUGGESTIONS = {
  ar: [
    "شركة «نوفا تك» للبرمجيات، بوث ركني 6×4 ارتفاع 4، ألوان أزرق وأبيض، في القاهرة 3 أيام",
    "عايز بوث فاخر لشركة عقارات، جزيرة 8×8، أسود وذهبي، فيه منطقة اجتماعات و3 شاشات",
    "بوث بسيط 3×3 لشركة أغذية بميزانية 60 ألف جنيه",
  ],
  en: [
    "Nova Tech, a software company: 6×4 corner booth, 4 m high, blue and white, in Dubai for 3 days",
    "A luxury real-estate booth, 8×8 island, black and gold, with a meeting area and 3 screens",
    "A simple 3×3 booth for a food brand with a budget of 15,000 USD",
  ],
};

interface Props {
  messages: UiMessage[];
  busy: boolean;
  modelLabel: string;
  canBuild: boolean;
  onSend: (text: string, images: string[]) => void;
  onBuild: () => void;
  onOpenSettings: () => void;
  /** صورة اسكتش/بوث قديم → المساعد يستخرج البيانات ويبني */
  onSketch?: (image: string) => void;
}

/** يصغّر الصورة قبل الإرسال (أقصى بُعد 1280px) */
export async function shrink(file: File): Promise<string> {
  const url = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
  const s = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.width * s));
  c.height = Math.max(1, Math.round(img.height * s));
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.88);
}

export function ChatPanel({ messages, busy, modelLabel, canBuild, onSend, onBuild, onOpenSettings, onSketch }: Props) {
  const { t, lang } = useLang();
  const [text, setText] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sketchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    // لو اللوحة مخفية (موبايل) scrollHeight بيبقى 0: نسيب الارتفاع للـ CSS
    if (ta.scrollHeight > 0) ta.style.height = Math.min(160, ta.scrollHeight) + "px";
  }, [text]);

  const send = () => {
    const msg = text.trim();
    if ((!msg && !images.length) || busy) return;
    onSend(msg, images);
    setText("");
    setImages([]);
  };

  return (
    <div className="chat">
      <div className="panel-head">
        <div>
          <h3>{t("المساعد", "Assistant")}</h3>
          <button className="model-chip" onClick={onOpenSettings} title={t("تغيير الموديل", "Change model")}>
            <span className="dot" /> {modelLabel}
          </button>
        </div>
      </div>

      <div className="chat-list" ref={listRef}>
        {messages.length === 0 && (
          <div className="chat-empty">
            <div className="chat-empty-mark">
              <Icon name="sparkles" size={22} />
            </div>
            <h4>{t("احكي عن شركتك والبوث", "Tell us about your company and booth")}</h4>
            <p>{t("اكتب بطريقتك أو ابعت اللوجو وصورة مرجعية، والمساعد هيملا كل البيانات تلقائياً.", "Describe it in your own words or send your logo and a reference image — the assistant fills in the brief for you.")}</p>
            {onSketch && (
              <button className="sketch-cta" onClick={() => sketchRef.current?.click()} disabled={busy}>
                <Icon name="pen" size={18} />
                <span>
                  <b>{t("حوّل اسكتش أو صورة لبوث", "Turn a sketch or photo into a booth")}</b>
                  <small>{t("ارسم على ورقة وصوّرها، أو ارفع صورة بوث قديم", "Snap a paper sketch or upload a photo of a past booth")}</small>
                </span>
              </button>
            )}
            <div className="suggestions">
              {SUGGESTIONS[lang].map((s) => (
                <button key={s} onClick={() => onSend(s, [])}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`msg ${m.role} ${m.error ? "err" : ""}`}>
            {m.images?.length ? (
              <div className="msg-images">
                {m.images.map((src, i) => (
                  <img key={i} src={src} alt={t("مرفق", "Attachment")} />
                ))}
              </div>
            ) : null}
            {m.text && <div className="msg-text">{m.text}</div>}
            {m.changed?.length ? (
              <div className="msg-changed">
                <Icon name="check" size={13} />
                {m.changed.map((c) => (
                  <span key={c}>{FIELD_LABELS[c] ? t(...FIELD_LABELS[c]) : c}</span>
                ))}
              </div>
            ) : null}
          </div>
        ))}
        {busy && (
          <div className="msg assistant typing">
            <span />
            <span />
            <span />
          </div>
        )}
      </div>

      {canBuild && messages.length > 0 && (
        <button className="build-inline" onClick={onBuild} disabled={busy}>
          <Icon name="cube" /> {t("ابني البوث بالبيانات الحالية", "Build the booth with this brief")}
        </button>
      )}

      <div className="composer">
        {images.length > 0 && (
          <div className="attachments">
            {images.map((src, i) => (
              <div key={i} className="att">
                <img src={src} alt="" />
                <button onClick={() => setImages(images.filter((_, j) => j !== i))} aria-label={t("إزالة", "Remove")}>
                  <Icon name="x" size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="composer-row">
          <button className="icon-btn" onClick={() => fileRef.current?.click()} title={t("إرفاق صورة أو لوجو", "Attach an image or logo")} aria-label={t("إرفاق صورة", "Attach image")}>
            <Icon name="clip" size={18} />
          </button>
          {onSketch && (
            <button className="icon-btn" onClick={() => sketchRef.current?.click()} disabled={busy} title={t("حوّل اسكتش أو صورة بوث لتصميم", "Turn a sketch or booth photo into a design")} aria-label={t("من اسكتش", "From a sketch")}>
              <Icon name="pen" size={18} />
            </button>
          )}
          <input
            ref={sketchRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f && onSketch) onSketch(await shrink(f));
            }}
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            hidden
            onChange={async (e) => {
              const files = [...(e.target.files ?? [])].slice(0, 4 - images.length);
              const urls = await Promise.all(files.map(shrink));
              setImages([...images, ...urls].slice(0, 4));
              e.target.value = "";
            }}
          />
          <textarea
            id="chat-input"
            ref={taRef}
            rows={1}
            value={text}
            placeholder={t("اكتب مواصفات شركتك والبوث…", "Describe your company and booth…")}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button className="send" onClick={send} disabled={busy || (!text.trim() && !images.length)} aria-label={t("إرسال", "Send")}>
            <Icon name="send" size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}
