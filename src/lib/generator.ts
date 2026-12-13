import { estimateCost, finalizeCost, regionFor } from "./cost";
import { ELEMENT_TYPES, MATERIALS, type BoothElement, type BoothInput, type BoothSpec } from "./schema";
import { tr } from "./i18n";

/**
 * مولد التصميم بالقواعد (Rules engine): يحوّل مدخلات الشركة لتصميم بوث
 * كامل بمقاسات دقيقة. بيُستخدم كنقطة بداية للـ AI وكبديل لو الـ AI مش متاح.
 */

type Side = "front" | "back" | "left" | "right";

export function openSidesFor(type: BoothInput["boothType"]): Side[] {
  switch (type) {
    case "inline":
      return ["front"];
    case "corner":
      return ["front", "right"];
    case "peninsula":
      return ["front", "left", "right"];
    case "island":
      return ["front", "back", "left", "right"];
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function mix(hex: string, other: string, t: number) {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(other.slice(1), 16);
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return "#" + [16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("");
}

export function generateRulesSpec(input: BoothInput): BoothSpec {
  const W = input.width;
  const D = input.depth;
  const H = input.height;
  const L = (ar: string, en: string) => tr(input.lang, ar, en);
  const has = (f: BoothInput["features"][number]) => input.features.includes(f);
  const open = openSidesFor(input.boothType);
  const closed = (s: Side) => !open.includes(s);
  const { primary, secondary, accent } = input.colors;
  const neutral = input.style === "luxury" ? "#1c1c1e" : input.style === "natural" ? "#efe6d8" : "#f4f5f7";
  const tier = input.tier ?? "balanced";
  const wallMat: BoothElement["material"] =
    tier === "economy"
      ? "mdf_painted"
      : input.style === "luxury" || input.style === "natural" || (tier === "premium" && input.style !== "tech")
        ? "wood_veneer"
        : input.style === "tech" || tier === "premium"
          ? "fabric_tension"
          : "mdf_painted";
  const floorMat: BoothElement["material"] =
    tier === "economy"
      ? "carpet"
      : input.style === "luxury" || input.style === "natural" || (tier === "premium" && input.style !== "tech" && input.style !== "industrial")
        ? "laminate_wood"
        : input.style === "industrial" || input.style === "tech"
          ? "vinyl_floor"
          : "carpet";

  const platformH = has("raised_floor") ? 0.1 : 0.02;
  // ارتفاع الحوائط: بين 2.5 و 4 م بدون تجاوز أقصى ارتفاع مسموح
  const wallH = r2(Math.min(H - platformH, Math.max(2.5, Math.min(4, H))));
  // الحوائط العالية (أكتر من 3 م) بتتعمل دبل (سُمك 20 سم) عشان تثبت من غير دعامات
  const t = wallH > 3 ? 0.2 : 0.1;
  const els: BoothElement[] = [];
  let n = 0;
  const add = (e: Omit<BoothElement, "id" | "notes" | "text" | "graphic" | "shape" | "rotationY" | "y"> & Partial<BoothElement>) => {
    els.push({
      id: `${e.type}_${++n}`,
      y: 0,
      rotationY: 0,
      text: "",
      graphic: false,
      shape: "box",
      notes: "",
      ...e,
      x: r2(e.x),
      z: r2(e.z),
      width: r2(e.width),
      depth: r2(e.depth),
      height: r2(e.height),
    } as BoothElement);
  };

  // الأرضية
  add({
    type: "platform",
    label: has("raised_floor") ? L("أرضية مرفوعة", "Raised floor") : L("تشطيب الأرضية", "Floor finish"),
    x: 0,
    z: 0,
    width: W,
    depth: D,
    height: platformH,
    color: floorMat === "carpet" ? mix(secondary, "#808080", 0.55) : floorMat === "laminate_wood" ? "#b08a5a" : "#d9dce1",
    material: floorMat,
    notes: has("raised_floor") ? L("هيكل خشبي 10 سم مع رامب للدخول وحافة ألومنيوم", "10 cm timber frame with access ramp and aluminium edge trim") : "",
  });
  const y0 = platformH;

  // الحوائط
  const storageW = has("storage_room") ? r2(Math.min(1.8, Math.max(1.2, W * 0.22))) : 0;
  const storageD = has("storage_room") ? r2(Math.min(1.5, Math.max(1.0, D * 0.3))) : 0;

  if (closed("back")) {
    add({
      type: "wall",
      label: L("الحائط الخلفي", "Back wall"),
      x: 0,
      z: -D / 2 + t / 2,
      y: y0,
      width: W,
      depth: t,
      height: wallH,
      color: neutral,
      material: wallMat,
      text: input.companyName,
      graphic: true,
      notes: L("ألواح MDF 18مم على هيكل خشبي، تثبيت الجرافيك بلاصق/قماش مشدود", "18 mm MDF panels on timber frame; graphics applied as adhesive vinyl or tension fabric"),
    });
    add({
      type: "header_fascia",
      label: L("شريط هيدر علوي", "Header fascia"),
      x: 0,
      z: -D / 2 + t + 0.03,
      y: y0 + wallH - 0.45,
      width: W,
      depth: 0.05,
      height: 0.45,
      color: primary,
      material: "acrylic",
      text: input.tagline || input.companyName,
      graphic: true,
    });
  }
  if (closed("left")) {
    add({
      type: "wall",
      label: L("الحائط الجانبي الأيسر", "Left side wall"),
      x: -W / 2 + t / 2,
      z: closed("back") ? t / 2 : 0,
      y: y0,
      width: closed("back") ? D - t : D,
      depth: t,
      height: wallH,
      rotationY: 90,
      color: mix(neutral, primary, 0.08),
      material: wallMat,
      text: input.companyName,
      graphic: true,
    });
  }
  if (closed("right")) {
    add({
      type: "wall",
      label: L("الحائط الجانبي الأيمن", "Right side wall"),
      x: W / 2 - t / 2,
      z: closed("back") ? t / 2 : 0,
      y: y0,
      width: closed("back") ? D - t : D,
      depth: t,
      height: wallH,
      rotationY: -90,
      color: mix(neutral, primary, 0.08),
      material: wallMat,
      text: input.companyName,
      graphic: true,
    });
  }

  // غرفة التخزين
  let backZoneMinX = -W / 2 + (closed("left") ? t : 0);
  let backZoneMaxX = W / 2 - (closed("right") ? t : 0);
  if (has("storage_room")) {
    const island = input.boothType === "island";
    const sx = island ? 0 : W / 2 - (closed("right") ? t : 0) - storageW / 2;
    const sz = island ? 0 : -D / 2 + (closed("back") ? t : 0) + storageD / 2;
    add({
      type: "storage_room",
      label: L("غرفة تخزين", "Storage room"),
      x: sx,
      z: sz,
      y: y0,
      width: storageW,
      depth: storageD,
      height: wallH,
      color: secondary,
      material: wallMat,
      text: island ? input.companyName : "",
      graphic: island,
      notes: L("باب 80 سم بقفل، رف داخلي، مخرج كهرباء", "80 cm lockable door, internal shelf, power outlet"),
    });
    if (!island) backZoneMaxX = sx - storageW / 2;
  }

  // الشاشات على الحائط الخلفي (أو حائط الغرفة في الجزيرة)
  if (has("screens") && input.screensCount > 0) {
    // شاشة 55 بوصة، أو 43 بوصة لو المساحة ضيقة
    const span0 = backZoneMaxX - backZoneMinX;
    const small = closed("back") && span0 < 1.7;
    const sw = small ? 0.96 : 1.22;
    const sh = small ? 0.54 : 0.69;
    const inchLbl = small ? 43 : 55;
    const count = Math.min(input.screensCount, Math.max(span0 >= sw + 0.1 || !closed("back") ? 1 : 0, Math.floor(span0 / (sw + 0.4))));
    if (closed("back")) {
      const span = backZoneMaxX - backZoneMinX;
      for (let i = 0; i < count; i++) {
        add({
          type: "screen",
          label: L(`شاشة ${inchLbl} بوصة ${i + 1}`, `${inchLbl}" screen ${i + 1}`),
          x: backZoneMinX + (span * (i + 1)) / (count + 1),
          z: -D / 2 + t + 0.04,
          y: y0 + 1.3,
          width: sw,
          depth: 0.06,
          height: sh,
          color: "#111111",
          material: "led",
          notes: L("حامل جداري ثابت، مشغل محتوى USB، مخرج كهرباء خلف الشاشة", "Fixed wall mount, USB media player, power outlet behind the screen"),
        });
      }
    } else {
      // جزيرة: شاشات على أوجه توتم/غرفة في المنتصف
      for (let i = 0; i < count; i++) {
        const ang = (i * 360) / count;
        const rad = (ang * Math.PI) / 180;
        const off = has("storage_room") ? storageD / 2 + 0.04 : 0.35;
        add({
          type: "screen",
          label: L(`شاشة 55 بوصة ${i + 1}`, `55" screen ${i + 1}`),
          x: Math.sin(rad) * off,
          z: Math.cos(rad) * off,
          y: y0 + 1.3,
          width: sw,
          depth: 0.06,
          height: sh,
          rotationY: ang,
          color: "#111111",
          material: "led",
        });
      }
    }
  }

  // كاونتر الاستقبال
  if (has("reception_counter")) {
    const cw = r2(Math.min(2, Math.max(1.2, W * 0.3)));
    const cx = open.includes("right") && !open.includes("left") ? W / 2 - cw / 2 - 0.6 : -W / 2 + cw / 2 + (closed("left") ? t : 0) + 0.6;
    add({
      type: "counter",
      label: L("كاونتر الاستقبال", "Reception counter"),
      x: input.boothType === "island" ? 0 : cx,
      z: input.boothType === "island" ? D / 2 - 0.9 : D / 2 - 0.75,
      y: y0,
      width: cw,
      depth: 0.6,
      height: 1.05,
      color: primary,
      material: "acrylic",
      text: input.companyName,
      graphic: true,
      notes: L("سطح كوريان أبيض، رف داخلي، إضاءة LED سفلية", "White Corian top, internal shelf, LED underlighting"),
    });
    if (has("brochure_stand")) {
      add({
        type: "brochure_stand",
        label: L("ستاند بروشورات", "Brochure stand"),
        x: Math.min(W / 2 - 0.25, (input.boothType === "island" ? 0 : cx) + cw / 2 + 0.35),
        z: D / 2 - 0.5,
        y: y0,
        width: 0.3,
        depth: 0.35,
        height: 1.4,
        color: "#e8e8e8",
        material: "acrylic",
      });
    }
  } else if (has("brochure_stand")) {
    add({ type: "brochure_stand", label: L("ستاند بروشورات", "Brochure stand"), x: 0, z: D / 2 - 0.4, y: y0, width: 0.3, depth: 0.35, height: 1.4, color: "#e8e8e8", material: "acrylic" });
  }

  // منطقة الاجتماعات
  const seats = Math.min(6, Math.max(2, Math.round(input.visitorsCapacity / 3) || 3));
  const tableR = seats > 4 ? 1.0 : 0.8;
  const meetR = tableR / 2 + 0.38 + 0.25; // نصف قطر منطقة الاجتماعات شامل الكراسي
  if (has("meeting_area") && W >= meetR * 2 + 0.3 && D >= meetR * 2 + 0.3) {
    const lim = (v: number, half: number) => Math.max(-half + meetR + 0.1, Math.min(half - meetR - 0.1, v));
    const mx = lim(open.includes("right") && !open.includes("left") ? -W / 4 : W / 4, W / 2);
    const mz = lim(input.boothType === "island" ? -D / 4 : D * 0.05, D / 2);
    add({ type: "table", label: L("طاولة اجتماعات", "Meeting table"), x: mx, z: mz, y: y0, width: tableR, depth: tableR, height: 0.75, color: "#fafafa", material: "laminate_wood", shape: "cylinder" });
    for (let i = 0; i < seats; i++) {
      const a = (i / seats) * Math.PI * 2;
      const rr = tableR / 2 + 0.38;
      add({
        type: "chair",
        label: L(`كرسي ${i + 1}`, `Chair ${i + 1}`),
        x: mx + Math.sin(a) * rr,
        z: mz + Math.cos(a) * rr,
        y: y0,
        width: 0.45,
        depth: 0.45,
        height: 0.85,
        rotationY: (a * 180) / Math.PI + 180,
        color: accent,
        material: "fabric_tension",
      });
    }
  }

  // أرفف المنتجات على الحائط الأيسر أو الخلفي
  if (has("product_shelves")) {
    const shelvesN = Math.max(1, Math.min(3, Math.floor(D / 1.6)));
    if (closed("left")) {
      for (let i = 0; i < shelvesN; i++) {
        add({
          type: "shelf",
          label: L(`رف عرض ${i + 1}`, `Display shelf ${i + 1}`),
          x: -W / 2 + t + 0.2,
          z: -D / 2 + 0.9 + i * 1.3,
          y: y0,
          width: 1.0,
          depth: 0.4,
          height: 2.0,
          rotationY: 90,
          color: neutral,
          material: "mdf_painted",
        });
      }
    } else {
      add({ type: "shelf", label: L("رف عرض", "Display shelf"), x: -W / 4, z: -D / 2 + 0.6, y: y0, width: 1.0, depth: 0.4, height: 2.0, color: neutral, material: "mdf_painted" });
    }
  }

  // لايت بوكس
  if (has("lightbox")) {
    if (closed("right") && !has("storage_room")) {
      add({ type: "lightbox", label: L("لايت بوكس", "Lightbox"), x: W / 2 - t - 0.06, z: 0, y: y0 + 0.6, width: Math.min(2, D * 0.45), depth: 0.1, height: Math.min(1.8, wallH - 0.8), rotationY: -90, color: accent, material: "fabric_tension", text: input.tagline || input.companyName, graphic: true });
    } else if (closed("left")) {
      add({ type: "lightbox", label: L("لايت بوكس", "Lightbox"), x: -W / 2 + t + 0.06, z: D / 2 - 0.9, y: y0 + 0.6, width: 1.2, depth: 0.1, height: Math.min(1.6, wallH - 0.8), rotationY: 90, color: accent, material: "fabric_tension", text: input.tagline || input.companyName, graphic: true });
    } else {
      add({ type: "lightbox", label: L("لايت بوكس قائم", "Freestanding lightbox"), x: -W / 2 + 0.6, z: -D / 2 + 0.6, y: y0, width: 1.0, depth: 0.3, height: Math.min(2.2, H - y0), rotationY: 45, color: accent, material: "fabric_tension", text: input.companyName, graphic: true });
    }
  }

  // توتم
  if (has("totem")) {
    const tx = open.includes("right") ? W / 2 - 0.4 : W / 2 - 0.5 - (closed("right") ? t : 0);
    add({ type: "totem", label: L("توتم الشعار", "Logo totem"), x: tx, z: D / 2 - 0.4, y: y0, width: 0.6, depth: 0.6, height: Math.min(2.6, H - y0), color: primary, material: "pvc_print", text: input.companyName, graphic: true });
  }

  // يافطة معلقة
  if (has("hanging_sign") && H >= 3.5) {
    const dia = r2(Math.min(4, Math.min(W, D) * 0.55));
    add({
      type: "hanging_sign",
      label: L("يافطة معلقة", "Hanging sign"),
      x: 0,
      z: 0,
      y: r2(H - 1.0),
      width: dia,
      depth: dia,
      height: 1.0,
      color: primary,
      material: "fabric_tension",
      shape: input.style === "industrial" || input.style === "minimal" ? "square_ring" : "ring",
      text: input.companyName,
      graphic: true,
      notes: L("تحتاج موافقة المنظم على نقاط التعليق (Rigging points)", "Requires organiser approval for rigging points"),
    });
  }

  // نباتات
  if (has("plants")) {
    const pts: [number, number][] = [
      [-W / 2 + 0.35, D / 2 - 0.35],
      [W / 2 - 0.35, -D / 2 + 0.5],
    ];
    if (input.boothType === "island") pts.push([W / 2 - 0.35, D / 2 - 0.35]);
    pts.forEach(([px, pz], i) => add({ type: "plant", label: L(`نبات ديكور ${i + 1}`, `Decor plant ${i + 1}`), x: px, z: pz, y: y0, width: 0.45, depth: 0.45, height: 1.3, color: "#3f7d4e", material: "foliage", shape: "cylinder" }));
  }

  // سبوت لايت
  if (has("spotlights")) {
    if (closed("back")) {
      const count = Math.max(2, Math.min(8, Math.round(W / 1.2)));
      for (let i = 0; i < count; i++) {
        add({ type: "spotlight", label: L(`سبوت ${i + 1}`, `Spotlight ${i + 1}`), x: -W / 2 + (W * (i + 0.5)) / count, z: -D / 2 + t + 0.25, y: y0 + wallH - 0.15, width: 0.12, depth: 0.12, height: 0.15, color: "#222222", material: "led" });
      }
    } else {
      [-1, 1].forEach((s, i) => add({ type: "spotlight", label: L(`سبوت ${i + 1}`, `Spotlight ${i + 1}`), x: s * W * 0.25, z: 0, y: Math.min(H - 0.15, wallH + 0.5), width: 0.12, depth: 0.12, height: 0.15, color: "#222222", material: "led" }));
    }
  }

  // أعمدة للجزيرة/البينينسولا بدون حوائط خلفية
  if (input.boothType === "island" && !has("storage_room")) {
    add({ type: "column", label: L("عمود مركزي بالشعار", "Central logo column"), x: 0, z: 0, y: y0, width: 0.6, depth: 0.6, height: Math.min(3, H - y0), color: secondary, material: "pvc_print", text: input.companyName, graphic: true });
  }

  relocateSmallItems(els, W, D);

  const spec: BoothSpec = {
    title: L(`بوث ${input.companyName}`, `${input.companyName} Booth`),
    conceptSummary: input.lang === "en" ? conceptEn(input, open.length) : `تصميم ${styleAr(input.style)} لبوث ${boothTypeAr(input.boothType)} بمساحة ${W}×${D} م (${r2(W * D)} م²) وارتفاع أقصى ${H} م، يعتمد على ألوان الهوية (${primary} / ${secondary} / ${accent}) مع إبراز اسم ${input.companyName} على الحائط الرئيسي${has("hanging_sign") && H >= 3.5 ? " واليافطة المعلقة" : ""}، وتوزيع واضح بين منطقة الاستقبال والعرض${has("meeting_area") ? " والاجتماعات" : ""}.`,
    footprint: { width: W, depth: D, maxHeight: H },
    openSides: open,
    palette: { primary, secondary, accent, neutral },
    elements: els,
    cost: { currency: "", items: [], subtotal: 0, contingencyPercent: 10, taxPercent: 0, total: 0, assumptions: [] },
    fabricationNotes: [
      L("كل المقاسات بالمتر ومن مركز الأرضية؛ يتم مراجعة المقاسات النهائية مع مخطط القاعة الرسمي.", "All dimensions are in metres from the floor centre; verify final dimensions against the official hall plan."),
      L("الحوائط: ألواح MDF 18مم على هيكل خشبي 5×5 سم، دهان أو تغليف بفينيل مطبوع.", "Walls: 18 mm MDF panels on a 5×5 cm timber frame, painted or wrapped in printed vinyl."),
      L("ملفات الطباعة مُضاف لها هامش نزف (Bleed) 30 مم من كل جانب.", "Print files include a 30 mm bleed on every side."),
      L("التأكد من اشتراطات المنظم: أقصى ارتفاع، مواد مقاومة للحريق، نقاط الكهرباء.", "Check organiser rules: maximum height, fire-retardant materials, power points."),
    ],
    timelineDays: Math.max(7, Math.round(7 + W * D * 0.3)),
  };
  spec.cost = estimateCost(spec.elements, input);
  // ضمان نهائي للالتزام بالحدود
  return sanitizeSpec(spec, input).spec;
}

/** النباتات والكراسي وستاندات البروشور اللي اتحطت فوق عنصر تاني بتتنقل لأقرب مكان فاضي (أو تتشال) */
function relocateSmallItems(els: BoothElement[], W: number, D: number) {
  const box = (e: BoothElement, x = e.x, z = e.z) => {
    const a = (e.rotationY * Math.PI) / 180;
    const hx = (Math.abs(Math.cos(a)) * e.width + Math.abs(Math.sin(a)) * e.depth) / 2;
    const hz = (Math.abs(Math.sin(a)) * e.width + Math.abs(Math.cos(a)) * e.depth) / 2;
    return { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, hx, hz };
  };
  const floor = (e: BoothElement) => !["platform", "spotlight", "hanging_sign", "header_fascia", "lightbox", "screen"].includes(e.type) && e.y < 0.3;
  const small = new Set(["plant", "chair", "brochure_stand"]);
  const hits = (m: BoothElement, x: number, z: number) => {
    const M = box(m, x, z);
    if (M.x0 < -W / 2 || M.x1 > W / 2 || M.z0 < -D / 2 || M.z1 > D / 2) return true;
    return els.some((o) => {
      if (o === m || !floor(o)) return false;
      if ((m.type === "chair" && (o.type === "table" || o.type === "chair"))) return false;
      const O = box(o);
      return Math.min(M.x1, O.x1) - Math.max(M.x0, O.x0) > 0.02 && Math.min(M.z1, O.z1) - Math.max(M.z0, O.z0) > 0.02;
    });
  };
  for (let i = els.length - 1; i >= 0; i--) {
    const e = els[i];
    if (!small.has(e.type) || !hits(e, e.x, e.z)) continue;
    let best: { x: number; z: number; d: number } | null = null;
    for (let x = -W / 2; x <= W / 2; x += 0.1)
      for (let z = -D / 2; z <= D / 2; z += 0.1) {
        const d = Math.hypot(x - e.x, z - e.z);
        if (d > 2.5 || (best && d >= best.d) || hits(e, x, z)) continue;
        best = { x, z, d };
      }
    if (best) {
      e.x = Math.round(best.x * 100) / 100;
      e.z = Math.round(best.z * 100) / 100;
    } else els.splice(i, 1);
  }
}

function styleAr(s: BoothInput["style"]) {
  return { modern: "عصري", minimal: "بسيط (Minimal)", luxury: "فاخر", tech: "تقني", natural: "طبيعي", industrial: "صناعي" }[s];
}
function conceptEn(input: BoothInput, openCount: number) {
  const { width: W, depth: D, height: H } = input;
  const { primary, secondary, accent } = input.colors;
  const style = { modern: "modern", minimal: "minimal", luxury: "luxury", tech: "tech-forward", natural: "natural", industrial: "industrial" }[input.style];
  const has = (f: BoothInput["features"][number]) => input.features.includes(f);
  return `A ${style} ${input.boothType} booth (${openCount} open side${openCount > 1 ? "s" : ""}) of ${W}×${D} m (${r2(W * D)} m²) with a maximum height of ${H} m, built around the brand colours (${primary} / ${secondary} / ${accent}). ${input.companyName} is featured on the main wall${has("hanging_sign") && H >= 3.5 ? " and the hanging sign" : ""}, with a clear split between reception and display${has("meeting_area") ? " and meetings" : ""}.`;
}
function boothTypeAr(s: BoothInput["boothType"]) {
  return { inline: "داخلي (جهة واحدة مفتوحة)", corner: "ركني (جهتين مفتوحتين)", peninsula: "شبه جزيرة (3 جهات مفتوحة)", island: "جزيرة (4 جهات مفتوحة)" }[s];
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * يضمن إن التصميم (خصوصاً اللي جاي من الـ AI) ملتزم بالمقاسات:
 * كل عنصر جوه حدود الأرضية، الارتفاع تحت الحد الأقصى، القيم سليمة.
 */
export function sanitizeSpec(spec: BoothSpec, input: BoothInput): { spec: BoothSpec; warnings: string[] } {
  const warnings: string[] = [];
  const L = (ar: string, en: string) => tr(input.lang, ar, en);
  const W = input.width;
  const D = input.depth;
  const H = input.height;
  const ids = new Set<string>();
  const elements: BoothElement[] = [];

  for (const raw of spec.elements.slice(0, 400)) {
    if (!ELEMENT_TYPES.includes(raw.type)) continue;
    const e: BoothElement = { ...raw };
    e.id = String(e.id ?? "").slice(0, 60);
    e.label = String(e.label ?? "").slice(0, 120);
    e.text = String(e.text ?? "").slice(0, 200);
    e.notes = String(e.notes ?? "").slice(0, 600);
    e.material = MATERIALS.includes(e.material) ? e.material : "mdf_painted";
    e.color = HEX.test(e.color) ? e.color : input.colors.secondary;
    e.width = clamp(num(e.width, 0.5), 0.02, Math.max(W, D));
    e.depth = clamp(num(e.depth, 0.5), 0.02, Math.max(W, D));
    e.height = clamp(num(e.height, 1), 0.01, H);
    e.rotationY = num(e.rotationY, 0) % 360;
    e.y = clamp(num(e.y, 0), 0, H);
    if (e.y + e.height > H + 1e-6) {
      warnings.push(L(`تم ضبط ارتفاع "${e.label}" ليلتزم بالحد الأقصى ${H} م`, `Adjusted the height of "${e.label}" to respect the ${H} m limit`));
      e.y = Math.max(0, H - e.height);
    }
    if (e.type === "platform") {
      e.width = W;
      e.depth = D;
      e.x = 0;
      e.z = 0;
      e.y = 0;
      e.rotationY = 0;
      e.height = clamp(e.height, 0.01, 0.2);
    }
    // حدود العنصر بعد الدوران
    const a = (e.rotationY * Math.PI) / 180;
    const hx = (Math.abs(Math.cos(a)) * e.width + Math.abs(Math.sin(a)) * e.depth) / 2;
    const hz = (Math.abs(Math.sin(a)) * e.width + Math.abs(Math.cos(a)) * e.depth) / 2;
    if (hx * 2 > W + 1e-6 || hz * 2 > D + 1e-6) {
      const s = Math.min(W / (hx * 2), D / (hz * 2));
      e.width *= s;
      e.depth *= s;
      warnings.push(L(`تم تصغير "${e.label}" ليناسب مساحة البوث`, `Scaled down "${e.label}" to fit the booth footprint`));
    }
    const hx2 = Math.min(hx, W / 2);
    const hz2 = Math.min(hz, D / 2);
    const nx = clamp(num(e.x, 0), -W / 2 + hx2, W / 2 - hx2);
    const nz = clamp(num(e.z, 0), -D / 2 + hz2, D / 2 - hz2);
    if (Math.abs(nx - e.x) > 0.02 || Math.abs(nz - e.z) > 0.02) warnings.push(L(`تم تحريك "${e.label}" لداخل حدود البوث`, `Moved "${e.label}" inside the booth boundary`));
    e.x = nx;
    e.z = nz;
    let id = e.id || `${e.type}_${elements.length + 1}`;
    while (ids.has(id)) id += "_";
    ids.add(id);
    e.id = id;
    (["x", "z", "y", "width", "depth", "height", "rotationY"] as const).forEach((k) => (e[k] = r2(e[k])));
    elements.push(e);
  }
  if (!elements.some((e) => e.type === "platform")) {
    elements.unshift({ id: "platform_0", type: "platform", label: L("الأرضية", "Floor"), x: 0, z: 0, y: 0, width: W, depth: D, height: 0.02, rotationY: 0, color: "#9aa0a6", material: "carpet", text: "", graphic: false, shape: "box", notes: "" });
  }
  const palette = { ...spec.palette };
  (Object.keys(palette) as (keyof typeof palette)[]).forEach((k) => {
    if (!HEX.test(palette[k])) palette[k] = k === "neutral" ? "#f4f5f7" : input.colors[k as "primary"] ?? "#888888";
  });
  return {
    spec: {
      ...spec,
      palette,
      footprint: { width: W, depth: D, maxHeight: H },
      elements,
      title: String(spec.title ?? "").slice(0, 160),
      conceptSummary: String(spec.conceptSummary ?? "").slice(0, 3000),
      fabricationNotes: (spec.fabricationNotes ?? []).slice(0, 40).map((n) => String(n).slice(0, 500)),
      timelineDays: clamp(num(spec.timelineDays, 14), 1, 365),
      cost: finalizeCost({
        ...spec.cost,
        // العملة لازم تكون كود ISO من 3 حروف (بتتطبع جوه HTML)
        currency: /^[A-Z]{3}$/.test(spec.cost.currency) ? spec.cost.currency : /^[A-Z]{3}$/.test(input.currency ?? "") ? input.currency! : regionFor(input.country).currency,
        items: spec.cost.items.map((i) => ({ ...i, item: String(i.item).slice(0, 200), specification: String(i.specification).slice(0, 400), unit: String(i.unit).slice(0, 30), source: String(i.source).slice(0, 400) })),
      }),
    },
    warnings,
  };
}

function num(v: unknown, d: number) {
  return typeof v === "number" && Number.isFinite(v) ? v : d;
}
function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}
