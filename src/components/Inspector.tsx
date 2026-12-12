"use client";

import { MATERIALS, type BoothElement } from "@/lib/schema";
import { Icon } from "./Icon";

const TYPE_LABELS: Record<BoothElement["type"], string> = {
  platform: "أرضية",
  wall: "حائط",
  counter: "كاونتر",
  screen: "شاشة",
  hanging_sign: "يافطة معلقة",
  shelf: "رف",
  table: "طاولة",
  chair: "كرسي",
  storage_room: "غرفة تخزين",
  lightbox: "لايت بوكس",
  plant: "نبات",
  spotlight: "سبوت",
  totem: "توتم",
  brochure_stand: "بروشورات",
  column: "عمود",
  header_fascia: "هيدر",
};

interface Props {
  element: BoothElement;
  onChange: (patch: Partial<BoothElement>) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onClose: () => void;
}

export function Inspector({ element: e, onChange, onDelete, onDuplicate, onClose }: Props) {
  const n = (k: keyof BoothElement, label: string, step = 0.05) => (
    <label className="field" htmlFor={`i-${k}`}>
      <span>{label}</span>
      <input
        id={`i-${k}`}
        type="number"
        step={step}
        value={e[k] as number}
        onChange={(ev) => {
          const v = parseFloat(ev.target.value);
          if (Number.isFinite(v)) onChange({ [k]: v } as Partial<BoothElement>);
        }}
      />
    </label>
  );
  return (
    <div className="inspector">
      <div className="insp-head">
        <div>
          <span className="tag">{TYPE_LABELS[e.type]}</span>
          <input className="insp-title" value={e.label} onChange={(ev) => onChange({ label: ev.target.value })} aria-label="اسم العنصر" />
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="إلغاء التحديد">
          <Icon name="x" />
        </button>
      </div>

      <h4>المقاس (متر)</h4>
      <div className="grid3">
        {n("width", "العرض")}
        {n("depth", "العمق")}
        {n("height", "الارتفاع")}
      </div>
      <h4>الموضع</h4>
      <div className="grid3">
        {n("x", "X")}
        {n("z", "Z")}
        {n("y", "Y (الارتفاع)")}
      </div>
      <div className="grid2">
        {n("rotationY", "الدوران °", 15)}
        <label className="field" htmlFor="i-color">
          <span>اللون</span>
          <div className="color-field">
            <input id="i-color" type="color" value={e.color} onChange={(ev) => onChange({ color: ev.target.value })} />
            <code dir="ltr">{e.color}</code>
          </div>
        </label>
      </div>
      <label className="field" htmlFor="i-mat">
        <span>الخامة</span>
        <select id="i-mat" dir="ltr" value={e.material} onChange={(ev) => onChange({ material: ev.target.value as BoothElement["material"] })}>
          {MATERIALS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </label>
      {["wall", "counter", "header_fascia", "totem", "column", "lightbox", "hanging_sign", "storage_room"].includes(e.type) && (
        <label className="field" htmlFor="i-text">
          <span>النص المطبوع</span>
          <input id="i-text" value={e.text} onChange={(ev) => onChange({ text: ev.target.value, graphic: true })} />
        </label>
      )}
      {e.notes && <p className="hint">{e.notes}</p>}

      <div className="nudge">
        <span className="hint">تحريك سريع</span>
        <div className="nudge-pad">
          <button onClick={() => onChange({ z: +(e.z - 0.1).toFixed(2) })} aria-label="للخلف">↑</button>
          <button onClick={() => onChange({ x: +(e.x - 0.1).toFixed(2) })} aria-label="لليسار">←</button>
          <button onClick={() => onChange({ rotationY: (e.rotationY + 90) % 360 })} aria-label="تدوير">
            <Icon name="rotate" size={14} />
          </button>
          <button onClick={() => onChange({ x: +(e.x + 0.1).toFixed(2) })} aria-label="لليمين">→</button>
          <button onClick={() => onChange({ z: +(e.z + 0.1).toFixed(2) })} aria-label="للأمام">↓</button>
        </div>
        <span className="hint">أو استخدم الأسهم و R من الكيبورد</span>
      </div>

      <div className="insp-actions">
        <button className="btn ghost" onClick={onDuplicate}>
          <Icon name="copy" /> تكرار
        </button>
        <button className="btn ghost danger" onClick={onDelete}>
          <Icon name="trash" /> حذف
        </button>
      </div>
    </div>
  );
}
