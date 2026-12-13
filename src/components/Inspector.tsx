"use client";

import { MATERIALS, type BoothElement } from "@/lib/schema";
import type { Lang } from "@/lib/i18n";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";

const TYPE_EN: Record<BoothElement["type"], string> = {
  platform: "Floor",
  wall: "Wall",
  counter: "Counter",
  screen: "Screen",
  hanging_sign: "Hanging sign",
  shelf: "Shelf",
  table: "Table",
  chair: "Chair",
  storage_room: "Storage room",
  lightbox: "Lightbox",
  plant: "Plant",
  spotlight: "Spotlight",
  totem: "Totem",
  brochure_stand: "Brochures",
  column: "Column",
  header_fascia: "Fascia",
};

export const typeLabel = (type: BoothElement["type"], lang: Lang) => (lang === "en" ? TYPE_EN[type] : TYPE_LABELS[type]);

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
  const { t, lang } = useLang();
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
          <span className="tag">{typeLabel(e.type, lang)}</span>
          <input className="insp-title" value={e.label} onChange={(ev) => onChange({ label: ev.target.value })} aria-label={t("اسم العنصر", "Element name")} />
        </div>
        <button className="icon-btn" onClick={onClose} aria-label={t("إلغاء التحديد", "Deselect")}>
          <Icon name="x" />
        </button>
      </div>

      <h4>{t("المقاس (متر)", "Size (m)")}</h4>
      <div className="grid3">
        {n("width", t("العرض", "Width"))}
        {n("depth", t("العمق", "Depth"))}
        {n("height", t("الارتفاع", "Height"))}
      </div>
      <h4>{t("الموضع", "Position")}</h4>
      <div className="grid3">
        {n("x", "X")}
        {n("z", "Z")}
        {n("y", t("Y (الارتفاع)", "Y (elevation)"))}
      </div>
      <div className="grid2">
        {n("rotationY", t("الدوران °", "Rotation °"), 15)}
        <label className="field" htmlFor="i-color">
          <span>{t("اللون", "Color")}</span>
          <div className="color-field">
            <input id="i-color" type="color" value={e.color} onChange={(ev) => onChange({ color: ev.target.value })} />
            <code dir="ltr">{e.color}</code>
          </div>
        </label>
      </div>
      <label className="field" htmlFor="i-mat">
        <span>{t("الخامة", "Material")}</span>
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
          <span>{t("النص المطبوع", "Printed text")}</span>
          <input id="i-text" value={e.text} onChange={(ev) => onChange({ text: ev.target.value, graphic: true })} />
        </label>
      )}
      {e.notes && <p className="hint">{e.notes}</p>}

      <div className="nudge">
        <span className="hint">{t("تحريك سريع", "Nudge")}</span>
        {/* الأسهم اتجاهات حقيقية في المشهد، فالترتيب ثابت LTR في اللغتين */}
        <div className="nudge-pad" dir="ltr">
          <button onClick={() => onChange({ z: +(e.z - 0.1).toFixed(2) })} aria-label={t("للخلف", "Back")}>↑</button>
          <button onClick={() => onChange({ x: +(e.x - 0.1).toFixed(2) })} aria-label={t("لليسار", "Left")}>←</button>
          <button onClick={() => onChange({ rotationY: (e.rotationY + 90) % 360 })} aria-label={t("تدوير", "Rotate")}>
            <Icon name="rotate" size={14} />
          </button>
          <button onClick={() => onChange({ x: +(e.x + 0.1).toFixed(2) })} aria-label={t("لليمين", "Right")}>→</button>
          <button onClick={() => onChange({ z: +(e.z + 0.1).toFixed(2) })} aria-label={t("للأمام", "Forward")}>↓</button>
        </div>
        <span className="hint">{t("أو استخدم الأسهم و R من الكيبورد", "Or use the arrow keys and R")}</span>
      </div>

      <div className="insp-actions">
        <button className="btn ghost" onClick={onDuplicate}>
          <Icon name="copy" /> {t("تكرار", "Duplicate")}
        </button>
        <button className="btn ghost danger" onClick={onDelete}>
          <Icon name="trash" /> {t("حذف", "Delete")}
        </button>
      </div>
    </div>
  );
}
