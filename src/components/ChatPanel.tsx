"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  images?: string[];
  changed?: string[];
  error?: boolean;
}

const FIELD_LABELS: Record<string, string> = {
  companyName: "اسم الشركة",
  tagline: "الشعار",
  industry: "المجال",
  colors: "الألوان",
  width: "العرض",
  depth: "العمق",
  height: "الارتفاع",
  boothType: "نوع البوث",
  style: "الأسلوب",
  features: "المكونات",
  screensCount: "الشاشات",
  visitorsCapacity: "الزوار",
  country: "الدولة",
  city: "المدينة",
  eventName: "المعرض",
  eventDays: "الأيام",
  budget: "الميزانية",
  currency: "العملة",
  notes: "الملاحظات",
};

const SUGGESTIONS = [
  "شركة «نوفا تك» للبرمجيات، بوث ركني 6×4 ارتفاع 4، ألوان أزرق وأبيض، في القاهرة 3 أيام",
  "عايز بوث فاخر لشركة عقارات، جزيرة 8×8، أسود وذهبي، فيه منطقة اجتماعات و3 شاشات",
  "بوث بسيط 3×3 لشركة أغذية بميزانية 60 ألف جنيه",
];

interface Props {
  messages: UiMessage[];
  busy: boolean;
  modelLabel: string;
  canBuild: boolean;
  onSend: (text: string, images: string[]) => void;
  onBuild: () => void;
  onOpenSettings: () => void;
}

/** يصغّر الصورة قبل الإرسال (أقصى بُعد 1280px) */
async function shrink(file: File): Promise<string> {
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

export function ChatPanel({ messages, busy, modelLabel, canBuild, onSend, onBuild, onOpenSettings }: Props) {
  const [text, setText] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(160, ta.scrollHeight) + "px";
  }, [text]);

  const send = () => {
    const t = text.trim();
    if ((!t && !images.length) || busy) return;
    onSend(t, images);
    setText("");
    setImages([]);
  };

  return (
    <div className="chat">
      <div className="panel-head">
        <div>
          <h3>المساعد</h3>
          <button className="model-chip" onClick={onOpenSettings} title="تغيير الموديل">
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
            <h4>احكي عن شركتك والبوث</h4>
            <p>اكتب بطريقتك أو ابعت اللوجو وصورة مرجعية، والمساعد هيملا كل البيانات تلقائياً.</p>
            <div className="suggestions">
              {SUGGESTIONS.map((s) => (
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
                  <img key={i} src={src} alt="مرفق" />
                ))}
              </div>
            ) : null}
            {m.text && <div className="msg-text">{m.text}</div>}
            {m.changed?.length ? (
              <div className="msg-changed">
                <Icon name="check" size={13} />
                {m.changed.map((c) => (
                  <span key={c}>{FIELD_LABELS[c] ?? c}</span>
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
          <Icon name="cube" /> ابني البوث بالبيانات الحالية
        </button>
      )}

      <div className="composer">
        {images.length > 0 && (
          <div className="attachments">
            {images.map((src, i) => (
              <div key={i} className="att">
                <img src={src} alt="" />
                <button onClick={() => setImages(images.filter((_, j) => j !== i))} aria-label="إزالة">
                  <Icon name="x" size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="composer-row">
          <button className="icon-btn" onClick={() => fileRef.current?.click()} title="إرفاق صورة أو لوجو" aria-label="إرفاق صورة">
            <Icon name="clip" size={18} />
          </button>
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
            placeholder="اكتب مواصفات شركتك والبوث…"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button className="send" onClick={send} disabled={busy || (!text.trim() && !images.length)} aria-label="إرسال">
            <Icon name="send" size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}
