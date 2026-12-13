import { powerKw } from "./carbon";
import { tr, type Lang } from "./i18n";
import type { BoothElement, BoothInput, BoothSpec } from "./schema";
import type { DesignCheck } from "./analysis";

/* ------------------------------------------------------------------ */
/*  فحص قابلية التنفيذ واللوائح الشائعة في أدلة العارضين                 */
/*  (Exhibitor manuals). القواعد عامة ومتعارف عليها؛ كل معرض له دليله،    */
/*  فالرسائل بتطلب التأكد من المنظم بدل ما تجزم.                         */
/* ------------------------------------------------------------------ */

export function complianceChecks(spec: BoothSpec, input: BoothInput, lang: Lang = "ar"): DesignCheck[] {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const sep = t("، ", ", ");
  const L = (e: BoothElement) => (lang === "en" ? `"${e.label}"` : `«${e.label}»`);
  const out: DesignCheck[] = [];
  const els = spec.elements.filter((e) => e.type !== "platform");
  const { width: W, depth: D } = spec.footprint;
  const area = W * D;
  const type = input.boothType;
  const top = (e: BoothElement) => e.y + e.height;
  const g = (c: Omit<DesignCheck, "group">): DesignCheck => ({ ...c, group: "build" });

  // 1) حد الارتفاع حسب نوع البوث
  const limit = type === "inline" || type === "corner" ? 2.5 : 5;
  const tall = els.filter((e) => top(e) > limit + 0.01 && e.type !== "hanging_sign" && e.type !== "spotlight");
  out.push(
    tall.length
      ? g({ id: "c-height", level: type === "corner" ? "info" : "warn", title: t(`عناصر أعلى من ${limit} م`, `Elements taller than ${limit} m`), detail: t(`${tall.slice(0, 4).map(L).join(sep)}. أغلب المعارض بتحدد ${limit} م للبوث ${type === "inline" ? "الداخلي" : type === "corner" ? "الركني" : "ده"}، وأعلى من كده محتاج موافقة إنشائية`, `${tall.slice(0, 4).map(L).join(sep)}. Most shows cap ${type} booths at ${limit} m; taller needs structural approval`), elementIds: tall.map((e) => e.id) })
      : g({ id: "c-height", level: "ok", title: t("الارتفاعات في الحدود الشائعة", "Heights within common limits"), detail: t(`حتى ${limit} م لنوع البوث ده`, `Up to ${limit} m for this booth type`) }),
  );

  // 2) خط الرؤية للجيران (Line of sight): في الداخلي والركني، أي حاجة أعلى من 1.2 م لازم تكون في النص الخلفي
  if (type === "inline" || type === "corner") {
    const block = els.filter((e) => e.z > 0.05 && top(e) > 1.2 && !["spotlight", "hanging_sign", "header_fascia", "chair", "plant"].includes(e.type) && !(e.type === "wall" && Math.abs(Math.abs(e.x) - W / 2) < 0.3));
    out.push(
      block.length
        ? g({ id: "c-los", level: type === "inline" ? "warn" : "info", title: t("عناصر عالية في النص الأمامي", "Tall elements in the front half"), detail: t(`${block.slice(0, 4).map(L).join(sep)}: قاعدة خط الرؤية بتمنع أي حاجة أعلى من 1.2 م في النص القدّامي عشان ما تحجبش الجيران`, `${block.slice(0, 4).map(L).join(sep)}: the line-of-sight rule keeps anything over 1.2 m out of the front half so neighbours stay visible`), elementIds: block.map((e) => e.id) })
        : g({ id: "c-los", level: "ok", title: t("خط الرؤية للجيران سليم", "Line of sight to neighbours is clear"), detail: t("مفيش عناصر أعلى من 1.2 م في النص الأمامي", "Nothing over 1.2 m in the front half") }),
    );
  }

  // 3) اليافطة المعلقة: موافقة تعليق (Rigging)
  const signs = els.filter((e) => e.type === "hanging_sign");
  if (signs.length)
    out.push(
      type === "inline"
        ? g({ id: "c-rigging", level: "warn", title: t("اليافطة المعلقة غالباً ممنوعة في البوث الداخلي", "Hanging signs are usually not allowed on inline booths"), detail: t("استبدلها بهيدر أو توتم، أو اتأكد من دليل العارض", "Replace it with a header or totem, or check the exhibitor manual"), elementIds: signs.map((e) => e.id) })
        : g({ id: "c-rigging", level: "info", title: t("اليافطة المعلقة محتاجة موافقة تعليق", "Hanging sign needs rigging approval"), detail: t("قدّم الرسم وطلب نقاط التعليق للمنظم قبل المعرض بـ 30–45 يوم، والتعليق بيتم بفريق القاعة المعتمد", "Submit drawings and order rigging points 30–45 days before the show; hall-approved riggers install it"), elementIds: signs.map((e) => e.id) }),
    );

  // 4) السلامة من الحريق
  const rooms = els.filter((e) => e.type === "storage_room");
  if (rooms.length || area >= 36)
    out.push(g({ id: "c-fire", level: "info", title: t("طفاية حريق وكاشف دخان", "Fire extinguisher and smoke detector"), detail: t(`${area >= 36 ? "البوث 36 م² أو أكتر: جهّز طفاية 6 كجم ظاهرة وسهل الوصول لها. " : ""}${rooms.length ? "الغرف المقفولة محتاجة كاشف دخان وباب ما يتقفلش من جوه." : ""}`, `${area >= 36 ? "Booths of 36 m² or more need a visible 6 kg extinguisher. " : ""}${rooms.length ? "Enclosed rooms need a smoke detector and a door that cannot lock from inside." : ""}`).trim() }));
  const fabrics = new Set(spec.elements.filter((e) => ["fabric_tension", "carpet", "pvc_print"].includes(e.material)).map((e) => e.material));
  if (fabrics.size) out.push(g({ id: "c-fr", level: "info", title: t("شهادات مقاومة الاشتعال للأقمشة", "Fire-retardant certificates for fabrics"), detail: t("المنظم بيطلب شهادة (B1 / M1 / NFPA 701) للقماش والموكيت والـ PVC؛ اطلبها من المورد قبل التنفيذ", "Organisers ask for B1 / M1 / NFPA 701 certificates for fabric, carpet and PVC — get them from the supplier before production") }));

  // 5) الوصول لذوي الإعاقة: جزء من الكاونتر منخفض
  const counters = els.filter((e) => e.type === "counter");
  if (counters.length && !counters.some((c) => c.height <= 0.9))
    out.push(g({ id: "c-access", level: "info", title: t("مفيش جزء منخفض في الكاونتر", "No lowered counter section"), detail: t("خلّي جزء من الكاونتر بعرض 90 سم على ارتفاع 76–86 سم لمستخدمي الكراسي المتحركة", "Add a 90 cm wide section at 76–86 cm high for wheelchair users"), elementIds: counters.map((e) => e.id) }));

  // 6) الزجاج
  const glass = els.filter((e) => e.material === "glass");
  if (glass.length) out.push(g({ id: "c-glass", level: "info", title: t("زجاج أمان", "Safety glass"), detail: t(`${glass.slice(0, 3).map(L).join(sep)}: استخدم زجاج سيكوريت أو لامينيتد بعلامة واضحة على ارتفاع النظر`, `${glass.slice(0, 3).map(L).join(sep)}: use tempered or laminated glass with visible markings at eye level`), elementIds: glass.map((e) => e.id) }));

  // 7) ثبات الحوائط والعناصر الرفيعة العالية
  const unstable = els.filter((e) => (e.type === "wall" && e.height > 3 && e.depth < 0.15) || ((e.type === "totem" || e.type === "column") && e.height / Math.max(0.05, Math.min(e.width, e.depth)) > 7));
  if (unstable.length) out.push(g({ id: "c-stable", level: "warn", title: t("عناصر محتاجة تثبيت إضافي", "Elements need extra bracing"), detail: t(`${unstable.slice(0, 4).map(L).join(sep)}: عالية ورفيعة؛ زوّد السُمك أو ركّب دعامات خلفية أو قاعدة تقيلة`, `${unstable.slice(0, 4).map(L).join(sep)}: tall and slim — thicken, add back bracing or a weighted base`), elementIds: unstable.map((e) => e.id) }));

  // 8) الكهرباء
  const kw = powerKw(spec);
  out.push(
    g({
      id: "c-power",
      level: kw > 10 ? "warn" : "info",
      title: t(`حمل الكهرباء المتوقع حوالي ${kw} كيلووات`, `Expected power load about ${kw} kW`),
      detail: kw > 10 ? t("اطلب توصيلة 3 فاز من المنظم بدري، ووزّع الأحمال على أكتر من خط", "Order a 3-phase connection early and split loads across circuits") : t(`اطلب من المنظم توصيلة ${Math.ceil(kw * 1.25)} كيلووات على الأقل (هامش 25%)`, `Order at least a ${Math.ceil(kw * 1.25)} kW connection from the organiser (25% headroom)`),
    }),
  );

  // 9) الأرضية المرفوعة: الكابلات
  const plat = spec.elements.find((e) => e.type === "platform");
  const screens = els.filter((e) => e.type === "screen").length;
  if ((!plat || plat.height < 0.05) && screens + els.filter((e) => e.type === "spotlight").length > 6)
    out.push(g({ id: "c-cables", level: "info", title: t("تمديد الكابلات", "Cable routing"), detail: t("مفيش أرضية مرفوعة: خطّط مسار الكابلات جوه الحوائط أو تحت أغطية أرضية مثبتة عشان محدش يتكعبل", "No raised floor: route cables inside walls or under fixed floor covers to avoid trip hazards") }));

  return out;
}
