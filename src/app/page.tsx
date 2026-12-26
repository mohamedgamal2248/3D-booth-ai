"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BriefPanel } from "@/components/BriefPanel";
import { ChatPanel, type UiMessage } from "@/components/ChatPanel";
import { CostSummary } from "@/components/CostSummary";
import { Icon } from "@/components/Icon";
import { Inspector } from "@/components/Inspector";
const ArDialog = dynamic(() => import("@/components/ArDialog").then((m) => m.ArDialog), { ssr: false });
import { Tour } from "@/components/Tour";
import { EventPanel } from "@/components/EventPanel";
import { VariantCompare } from "@/components/VariantCompare";
import { defaultEventPlan, safeEventPlan, type EventPlan } from "@/lib/event";
import { qrMatrix, touchpointTarget } from "@/lib/qr";
import { RENTALS, rentalLabel, type RentalItem } from "@/lib/rentals";
import { useLang } from "@/components/LangProvider";
import { localeOf, type Lang } from "@/lib/i18n";
import type { RenderMood } from "@/lib/ai/image";
import { DEFAULT_SETTINGS, SettingsDialog, providerLabel, providerPayload, type AiSettings } from "@/components/SettingsDialog";
import type { BoothViewerHandle } from "@/components/BoothViewer";
import type { AiProvider } from "@/lib/ai/types";
import { estimateCost, usdToLocal } from "@/lib/cost";
import { floorPlanDxf, floorPlanSvg, printFiles } from "@/lib/export/drawings";
import { ELEVATION_LABELS, ELEVATION_SIDES, elevationSvg, elevationsDxf } from "@/lib/export/elevations";
import { proposalHtml, type ProposalLang } from "@/lib/export/proposal";
import { findUrl } from "@/lib/brand";
import { VARIANT_TIERS, tierInfo, tierInput } from "@/lib/variants";
import { downloadBlob } from "@/lib/download";
// أدوات التصدير (فيها three.js exporters) بتتحمّل وقت الاستخدام بس
const exporters = () => import("@/lib/export/package");
import { bomCsv, reportHtml } from "@/lib/export/report";
import { generateRulesSpec } from "@/lib/generator";
import { BoothInputSchema, type BoothElement, type BoothInput, type BoothSpec, type GenerationResult, type Tier } from "@/lib/schema";
import { decodeProject, encodeProject } from "@/lib/share";
import { safeProject } from "@/lib/safeProject";
import { clampCenter, halfExtents } from "@/lib/extents";
import { isSafeImageDataUrl } from "@/lib/safeImage";
import { analyzeDesign, autoFixOverlaps, findFreeSpot, heatmapSvg } from "@/lib/analysis";
import { library, type LibraryItem } from "@/lib/library";
import { EMPTY_REVIEW, commentsToNotes, reviewStatus, safeReview, type Review } from "@/lib/review";
import type { BrandAssets } from "@/lib/three/textures";

const BoothViewer = dynamic(() => import("@/components/BoothViewer").then((m) => m.BoothViewer), {
  ssr: false,
  loading: () => (
    <div className="viewer loading">
      <div className="pulse" />
    </div>
  ),
});

const defaultInput = (lang: Lang): BoothInput => ({
  companyName: "Nova Tech",
  tagline: "Smart solutions for a better future",
  industry: lang === "en" ? "Technology" : "تكنولوجيا",
  colors: { primary: "#111111", secondary: "#f5f5f5", accent: "#8a8a8a" },
  width: 6,
  depth: 4,
  height: 4,
  boothType: "corner",
  style: "modern",
  tier: "balanced",
  features: ["reception_counter", "screens", "storage_room", "meeting_area", "hanging_sign", "lightbox", "plants", "spotlights", "brochure_stand"],
  screensCount: 2,
  visitorsCapacity: 12,
  country: "Egypt",
  city: lang === "en" ? "Cairo" : "القاهرة",
  eventName: "",
  eventDays: 3,
  budget: 0,
  currency: "",
  notes: "",
  lang,
});
const DEFAULT_INPUT = defaultInput("ar");

/** تنسيق المبالغ حسب لغة الواجهة */
function money(n: number, currency: string, lang: Lang) {
  try {
    return new Intl.NumberFormat(localeOf(lang), { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n).toLocaleString(localeOf(lang))} ${currency}`;
  }
}

interface RenderShot {
  id: string;
  url: string;
  mood: RenderMood;
  at: string;
}

interface Version {
  id: string;
  at: string;
  label: string;
  input: BoothInput;
  result: GenerationResult;
}

const LS_SETTINGS = "booth-ai:settings";
const LS_PROJECT = "booth-ai:project";
const uid = () => Math.random().toString(36).slice(2, 10);
const r2 = (n: number) => Math.round(n * 100) / 100;
const timeLabel = (lang: Lang) => new Date().toLocaleTimeString(localeOf(lang), { hour: "2-digit", minute: "2-digit" });

type BottomTab = "cost" | "renders" | "event" | "review" | "analysis" | "variants" | "elements" | "plan" | "files" | "versions";

interface Variant {
  tier: Tier;
  input: BoothInput;
  status: "loading" | "done" | "error";
  result?: GenerationResult;
  error?: string;
  log?: string;
}
type Pane = "chat" | "design" | "brief";

export default function Studio() {
  const { t, lang, setLang } = useLang();
  const fmt = useCallback((n: number, cur: string) => money(n, cur, lang), [lang]);
  /** هيدرز كل طلبات الـ API (لغة رسائل الأخطاء) */
  const jsonHeaders = { "Content-Type": "application/json", "X-Lang": lang };
  const [renders, setRenders] = useState<RenderShot[]>([]);
  const [renderBusy, setRenderBusy] = useState(false);
  const [renderMood, setRenderMood] = useState<RenderMood>("hall");
  const [renderView, setRenderView] = useState<"current" | "iso" | "iso2" | "front">("current");
  const [renderOpen, setRenderOpen] = useState<RenderShot | null>(null);
  const touched = useRef(false);
  const tiers = useMemo(() => tierInfo(lang), [lang]);
  const reviewLabels = useMemo(() => reviewStatus(lang), [lang]);
  const libItems = useMemo(() => library(lang), [lang]);
  const [input, setInput] = useState<BoothInput>(DEFAULT_INPUT);
  const [resultInput, setResultInput] = useState<BoothInput>(DEFAULT_INPUT);
  const [result, setResult] = useState<GenerationResult>(() => ({ spec: generateRulesSpec(DEFAULT_INPUT), source: "rules", warnings: [], research: [] }));
  const [logo, setLogo] = useState<string | null>(null);
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);
  const [settings, setSettings] = useState<AiSettings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [serverKeys, setServerKeys] = useState<Record<AiProvider, boolean>>({ claude: false, meta: false, custom: false });
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [building, setBuilding] = useState(false);
  const [buildLog, setBuildLog] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [past, setPast] = useState<BoothSpec[]>([]);
  const [future, setFuture] = useState<BoothSpec[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [costStale, setCostStale] = useState(false);
  const [tab, setTab] = useState<BottomTab>("cost");
  const [sideTab, setSideTab] = useState<"brief" | "element">("brief");
  const [pane, setPane] = useState<Pane>("design");
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [variantsBusy, setVariantsBusy] = useState(false);
  const [planView, setPlanView] = useState<"plan" | "elevations">("plan");
  const [arOpen, setArOpen] = useState(false);
  const [review, setReview] = useState<Review>(EMPTY_REVIEW);
  const [draftComment, setDraftComment] = useState("");
  const [tourPane, setTourPane] = useState<Pane | null>(null);
  const [eventPlan, setEventPlan] = useState<EventPlan>(() => defaultEventPlan("ar"));
  const onTourStep = useCallback((p: Pane | null) => {
    setTourPane(p);
    if (p) setPane(p);
  }, []);
  const viewer = useRef<BoothViewerHandle>(null);
  const spec = result.spec;

  const notify = useCallback((t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((x) => (x === t ? null : x)), 2600);
  }, []);

  /* ---------------- تحميل الحالة المحفوظة / رابط المشاركة ---------------- */
  useEffect(() => {
    fetch("/api/generate")
      .then((r) => r.json())
      .then((k) => setServerKeys({ claude: !!k.claude, meta: !!k.meta, custom: !!k.custom }))
      .catch(() => {});
    try {
      const s = JSON.parse(localStorage.getItem(LS_SETTINGS) || "null");
      if (s) setSettings({ ...DEFAULT_SETTINGS, ...s, configs: { ...DEFAULT_SETTINGS.configs, ...s.configs } });
    } catch {}
    (async () => {
      const hash = location.hash.match(/#p=([\w-]+)/)?.[1];
      if (hash) {
        const raw = await decodeProject(hash);
        const p = safeProject(raw);
        if (!p) notify(t("رابط المشاركة غير صالح", "Invalid share link"));
        if (p) {
          const inp = p.input;
          setInput(inp);
          setResultInput(inp);
          setResult(p.result);
          const rv = safeReview(raw?.review);
          setReview(rv);
          if (rv.comments.length || rv.status !== "draft") setTab("review");
          touched.current = true;
          notify(t("تم فتح المشروع المشارك", "Shared project opened"));
          history.replaceState(null, "", location.pathname);
          setLoaded(true);
          return;
        }
      }
      try {
        const saved = JSON.parse(localStorage.getItem(LS_PROJECT) || "null");
        const proj = saved && safeProject({ input: saved.resultInput ?? saved.input, result: saved.result });
        if (proj) {
          touched.current = true;
          setInput(BoothInputSchema.parse(saved.input));
          setResultInput(proj.input);
          setResult(proj.result);
          setMessages(
            (Array.isArray(saved.messages) ? saved.messages : [])
              .filter((m: UiMessage) => m && (m.role === "user" || m.role === "assistant") && typeof m.text === "string")
              .map((m: UiMessage) => ({ id: String(m.id ?? uid()), role: m.role, text: m.text, changed: Array.isArray(m.changed) ? m.changed.map(String) : undefined, error: !!m.error })),
          );
          setVersions(
            (Array.isArray(saved.versions) ? saved.versions : []).flatMap((v: Version) => {
              const ok = safeProject(v);
              return ok ? [{ id: String(v.id), at: String(v.at), label: String(v.label), ...ok }] : [];
            }),
          );
          setReview(safeReview(saved.review));
          if (isSafeImageDataUrl(saved.logo)) setLogo(saved.logo);
          if (saved.event) setEventPlan(safeEventPlan(saved.event));
        }
      } catch {}
      setLoaded(true);
    })();
  }, [notify]);

  // حفظ تلقائي
  useEffect(() => {
    if (!loaded) return;
    const t = window.setTimeout(() => {
      try {
        const data = {
          input,
          resultInput,
          result,
          messages: messages.slice(-30).map((m) => ({ ...m, images: undefined })),
          versions: versions.slice(0, 6),
          logo: logo && logo.length < 400_000 ? logo : null,
          review,
          event: eventPlan,
        };
        localStorage.setItem(LS_PROJECT, JSON.stringify(data));
      } catch {
        /* المساحة ممتلئة: نتجاهل */
      }
    }, 600);
    return () => window.clearTimeout(t);
  }, [loaded, input, resultInput, result, messages, versions, logo, review, eventPlan]);

  useEffect(() => {
    if (!logo) return setLogoImg(null);
    const img = new Image();
    img.onload = () => setLogoImg(img);
    img.src = logo;
  }, [logo]);

  // أسماء نقاط الـ QR الافتراضية بلغة الواجهة (لحد ما المستخدم يعدّلها)
  useEffect(() => {
    setEventPlan((p) => (p.touchpoints.length === 2 && p.touchpoints.every((x) => !x.value && [...defaultEventPlan("ar").touchpoints, ...defaultEventPlan("en").touchpoints].some((d) => d.label === x.label && d.kind === x.kind)) && p.touchpoints.map((x) => x.id).join() === "lead,site" ? { ...p, touchpoints: defaultEventPlan(lang).touchpoints } : p));
  }, [lang, loaded]);

  // أكواد QR على الكاونتر والتوتم في الـ 3D (أول نقطة صالحة لكل مكان)
  const [qrCounter, qrTotem] = useMemo(() => {
    if (!eventPlan.showQrOnBooth) return [null, null];
    const ctx = { companyName: resultInput.companyName, eventName: resultInput.eventName, lang };
    const pick = (place: "counter" | "totem") => {
      for (const tp of eventPlan.touchpoints) {
        if (tp.place !== place) continue;
        const target = touchpointTarget(tp, ctx);
        if (target) return qrMatrix(target);
      }
      return null;
    };
    return [pick("counter"), pick("totem")];
  }, [eventPlan.showQrOnBooth, eventPlan.touchpoints, resultInput.companyName, resultInput.eventName, lang]);
  const brand: BrandAssets = useMemo(() => ({ companyName: resultInput.companyName, tagline: resultInput.tagline, logo: logoImg, qrCounter, qrTotem }), [resultInput.companyName, resultInput.tagline, logoImg, qrCounter, qrTotem]);

  const saveSettings = (s: AiSettings) => {
    setSettings(s);
    setSettingsOpen(false);
    const toStore = s.remember ? s : { ...s, configs: Object.fromEntries(Object.entries(s.configs).map(([k, c]) => [k, { ...c, apiKey: "" }])) };
    localStorage.setItem(LS_SETTINGS, JSON.stringify(toStore));
    notify(t("تم حفظ الإعدادات", "Settings saved"));
  };

  // أول زيارة (مفيش مشروع محفوظ): التصميم الافتراضي بلغة الواجهة
  useEffect(() => {
    if (!loaded || touched.current || resultInput.lang === lang) return;
    if (past.length || versions.length || messages.length) return;
    const d = defaultInput(lang);
    setInput(d);
    setResultInput(d);
    setResult({ spec: generateRulesSpec(d), source: "rules", warnings: [], research: [] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, lang]);

  /* ---------------- التعديل على التصميم (مع تراجع/إعادة) ---------------- */
  const commitSpec = useCallback(
    (next: BoothSpec) => {
      touched.current = true;
      setPast((p) => [...p.slice(-49), result.spec]);
      setFuture([]);
      if (result.source === "rules") next = { ...next, cost: estimateCost(next.elements, resultInput) };
      else setCostStale(true);
      setResult((r) => ({ ...r, spec: next }));
    },
    [result.spec, result.source, resultInput],
  );

  const updateElement = useCallback(
    (id: string, patch: Partial<BoothElement>) => {
      const { width: W, depth: D, maxHeight: H } = spec.footprint;
      commitSpec({
        ...spec,
        elements: spec.elements.map((e) => {
          if (e.id !== id) return e;
          const n = { ...e, ...patch };
          n.width = Math.min(Math.max(0.02, n.width), Math.max(W, D));
          n.depth = Math.min(Math.max(0.02, n.depth), Math.max(W, D));
          n.height = Math.min(Math.max(0.01, n.height), H);
          n.y = Math.min(Math.max(0, n.y), H - n.height);
          if (n.type === "platform") return { ...n, x: 0, z: 0, width: W, depth: D, rotationY: 0 };
          // لو الأبعاد/الدوران خلّت العنصر أكبر من البوث، نصغّره بنفس النسبة
          const ext = halfExtents(n);
          if (ext.hx * 2 > W || ext.hz * 2 > D) {
            const s = Math.min(W / (ext.hx * 2), D / (ext.hz * 2));
            n.width = Math.round(n.width * s * 100) / 100;
            n.depth = Math.round(n.depth * s * 100) / 100;
          }
          const cc = clampCenter(n, n.x, n.z, W, D);
          n.x = Math.round(cc.x * 100) / 100;
          n.z = Math.round(cc.z * 100) / 100;
          return n;
        }),
      });
    },
    [spec, commitSpec],
  );

  const undo = useCallback(() => {
    if (!past.length) return;
    setFuture((f) => [result.spec, ...f]);
    setResult((r) => ({ ...r, spec: past[past.length - 1] }));
    setPast((p) => p.slice(0, -1));
  }, [past, result.spec]);
  const redo = useCallback(() => {
    if (!future.length) return;
    setPast((p) => [...p, result.spec]);
    setResult((r) => ({ ...r, spec: future[0] }));
    setFuture((f) => f.slice(1));
  }, [future, result.spec]);

  const selected = spec.elements.find((e) => e.id === selectedId) ?? null;
  const select = (id: string | null) => {
    setSelectedId(id);
    if (id) {
      setSideTab("element");
      if (window.innerWidth < 1100) setPane("brief");
    } else setSideTab("brief");
  };
  const deleteSelected = () => {
    if (!selected) return;
    commitSpec({ ...spec, elements: spec.elements.filter((e) => e.id !== selected.id) });
    select(null);
  };
  const duplicateSelected = () => {
    if (!selected) return;
    const id = `${selected.type}_${uid()}`;
    commitSpec({ ...spec, elements: [...spec.elements, { ...selected, id, label: selected.label + t(" (نسخة)", " (copy)"), x: r2(selected.x + 0.3), z: r2(selected.z + 0.3) }] });
    setSelectedId(id);
  };
  const addElement = (item: LibraryItem) => {
    const proto = { ...item.make(spec, resultInput.companyName), id: `${item.type}_${uid()}`, x: 0, z: 0 } as BoothElement;
    const at = findFreeSpot(spec, proto);
    const el = { ...proto, ...at };
    commitSpec({ ...spec, elements: [...spec.elements, el] });
    setSelectedId(el.id);
    setSideTab("element");
    notify(t(`اتضاف ${item.label} — اسحبه في الـ 3D لمكانه`, `${item.label} added — drag it into place in 3D`));
  };
  const addRental = (r: RentalItem) => {
    const label = rentalLabel(r, lang);
    const proto = { ...r.make(spec), label, notes: t("إيجار من الكتالوج", "Catalogue rental"), id: `rent_${r.key}_${uid()}`, x: 0, z: 0 } as BoothElement;
    const el = { ...proto, ...findFreeSpot(spec, proto) };
    commitSpec({ ...spec, elements: [...spec.elements, el] });
    setSelectedId(el.id);
    setSideTab("element");
    notify(t(`اتضاف ${label} (إيجار) — اسحبه في الـ 3D لمكانه`, `${label} (rental) added — drag it into place in 3D`));
  };
  const fixOverlaps = () => {
    const f = autoFixOverlaps(spec, lang);
    if (!f.moved.length) return notify(t("مفيش تداخل يتصلّح تلقائياً", "No overlaps to fix automatically"));
    commitSpec(f.spec);
    notify(t(`اتحركت ${f.moved.length} عناصر لفصل التداخل`, `Moved ${f.moved.length} elements to separate overlaps`));
  };
  const addComment = () => {
    const text = draftComment.trim();
    if (!text) return;
    setReview((r) => ({
      ...r,
      status: r.status === "approved" ? "changes" : r.status,
      comments: [...r.comments, { id: uid(), elementId: selected?.id ?? null, elementLabel: selected?.label ?? "", text: text.slice(0, 1000), author: r.reviewer, at: new Date().toLocaleString(localeOf(lang), { dateStyle: "short", timeStyle: "short" }), resolved: false }],
    }));
    setDraftComment("");
  };
  const applyComments = () => {
    const notes = commentsToNotes(review.comments, lang);
    if (!notes) return notify(t("مفيش تعليقات مفتوحة", "No open comments"));
    const base = validInput();
    if (!base) return;
    const next = { ...base, notes: `${base.notes ? base.notes + "\n\n" : ""}${notes}`.slice(0, 2000) };
    setInput(next);
    setReview((r) => ({ ...r, comments: r.comments.map((c) => ({ ...c, resolved: true })) }));
    build(next);
  };
  const recalcCost = () => {
    commitSpec({ ...spec, cost: estimateCost(spec.elements, resultInput) });
    setCostStale(false);
    notify(t("تم تحديث التكلفة حسب التعديلات", "Cost updated to match your edits"));
  };

  // اختصارات الكيبورد
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]") || document.body.dataset.walk) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (!selected) return;
      const step = e.shiftKey ? 0.5 : 0.1;
      const moves: Record<string, Partial<BoothElement>> = {
        ArrowLeft: { x: r2(selected.x - step) },
        ArrowRight: { x: r2(selected.x + step) },
        ArrowUp: { z: r2(selected.z - step) },
        ArrowDown: { z: r2(selected.z + step) },
      };
      if (moves[e.key]) {
        e.preventDefault();
        updateElement(selected.id, moves[e.key]);
      } else if (e.key.toLowerCase() === "r") updateElement(selected.id, { rotationY: (selected.rotationY + (e.shiftKey ? 15 : 90)) % 360 });
      else if (e.key === "Delete" || e.key === "Backspace") deleteSelected();
      else if (e.key === "Escape") select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* ---------------- الشات ---------------- */
  async function sendChat(text: string, images: string[]): Promise<BoothInput | null> {
    touched.current = true;
    const userMsg: UiMessage = { id: uid(), role: "user", text, images };
    const next = [...messages, userMsg];
    setMessages(next);
    setChatBusy(true);
    let brief: BoothInput = { ...input, lang };
    const site = findUrl(text);
    if (site) {
      const got = await importBrand(site);
      if (got) brief = { ...brief, ...got.patch };
      setMessages((m) => [
        ...m,
        {
          id: uid(),
          role: "assistant",
          text: got
            ? t(
                `سحبت الهوية من ${site}: ${[got.patch.companyName && "الاسم", got.patch.tagline && "الشعار", got.patch.colors && "الألوان", got.logo && "اللوجو"].filter(Boolean).join("، ")}.`,
                `Imported the brand from ${site}: ${[got.patch.companyName && "name", got.patch.tagline && "tagline", got.patch.colors && "colors", got.logo && "logo"].filter(Boolean).join(", ")}.`,
              )
            : t(`ما قدرتش أفتح ${site}، كمّل بالكلام وأنا أملا البيانات.`, `Couldn't open ${site} — keep describing it and I'll fill in the brief.`),
          changed: got ? Object.keys(got.patch) : undefined,
        },
      ]);
    }
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({
          lang,
          brief,
          provider: providerPayload(settings),
          messages: next.filter((m) => !m.error).slice(-20).map((m) => ({ role: m.role, text: m.text, images: m.images })),
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setInput({ ...j.brief, lang });
      if (j.changed?.length) {
        setFlash(new Set(j.changed));
        window.setTimeout(() => setFlash(new Set()), 2200);
        setSideTab("brief");
      }
      // أول صورة مع لوجو → استخدمها كلوجو لو مفيش
      if (images.length && !logo && /لوجو|شعار|logo/i.test(text) && isSafeImageDataUrl(images[0])) setLogo(images[0]);
      setMessages((m) => [...m, { id: uid(), role: "assistant", text: j.reply, changed: j.changed }]);
      return j.changed?.length ? { ...j.brief, lang } : null;
    } catch (e) {
      setMessages((m) => [...m, { id: uid(), role: "assistant", text: `${t("حصلت مشكلة", "Something went wrong")}: ${e instanceof Error ? e.message : e}`, error: true }]);
      return null;
    } finally {
      setChatBusy(false);
    }
  }

  /** اسكتش أو صورة بوث قديم → المساعد يستخرج البيانات → بناء تلقائي */
  const hasAi = settings.provider === "auto" ? Object.values(serverKeys).some(Boolean) : settings.provider !== "rules";
  async function sketchToBooth(img: string) {
    if (!hasAi) {
      notify(t("تحويل الاسكتش محتاج موديل ذكاء اصطناعي يشوف الصور: ضيف مفتاح من الإعدادات", "Sketch conversion needs an AI model that can see images — add a key in Settings"));
      setSettingsOpen(true);
      return;
    }
    setPane("chat");
    const brief = await sendChat(
      t(
        "ده اسكتش أو صورة لبوث. استخرج منه المقاسات ونوع البوث والمكونات والألوان والأسلوب وتوزيع العناصر، وحدّث البيانات عشان أبنيه.",
        "This is a sketch or photo of a booth. Extract the size, booth type, components, colors, style and layout, and update the brief so I can build it.",
      ),
      [img],
    );
    if (brief) build(brief);
    else notify(t("ما قدرتش أستخرج بيانات كفاية من الصورة؛ كمّل بالكلام في الشات", "Couldn't extract enough from the image — continue in the chat"));
  }

  /* ---------------- البناء ---------------- */
  /** طلب تصميم واحد من السيرفر (NDJSON stream) */
  async function generateOnce(inp: BoothInput, onStatus: (m: string) => void): Promise<GenerationResult> {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ lang, input: { ...inp, lang }, provider: providerPayload(settings) }),
    });
    if (!res.ok || !res.body) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || `HTTP ${res.status}`);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let final: GenerationResult | null = null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const ev = JSON.parse(line);
        if (ev.type === "status") onStatus(ev.message);
        else if (ev.type === "result") final = ev.result;
        else if (ev.type === "error") throw new Error(ev.message);
      }
    }
    if (!final) throw new Error(t("لم يصل التصميم", "The design was not received"));
    return final;
  }

  function applyResult(done: GenerationResult, inp: BoothInput, label?: string) {
    touched.current = true;
    setPast((p) => [...p.slice(-49), result.spec]);
    setFuture([]);
    setResult(done);
    setResultInput(inp);
    setCostStale(false);
    select(null);
    setVersions((v) => [{ id: uid(), at: timeLabel(lang), label: label ?? `${inp.width}×${inp.depth} · ${done.source === "ai" ? done.model : t("محلي", "local")}`, input: inp, result: done }, ...v].slice(0, 12));
  }

  const validInput = () => {
    const parsed = BoothInputSchema.safeParse(input);
    if (!parsed.success) {
      notify(t("راجع البيانات: ", "Check the brief: ") + parsed.error.issues.map((i) => i.path.join(".")).join(t("، ", ", ")));
      return null;
    }
    return { ...parsed.data, lang };
  };

  async function build(override?: BoothInput) {
    const inp = override ? { ...override, lang } : validInput();
    if (!inp) return;
    setBuilding(true);
    setBuildLog([t("بدء البناء…", "Starting build…")]);
    setPane("design");
    select(null);
    try {
      const done = await generateOnce(inp, (m) => setBuildLog((l) => [...l, m]));
      applyResult(done, inp);
      setMessages((m) => [
        ...m,
        {
          id: uid(),
          role: "assistant",
          text: t(
            `✓ البوث اتبنى: ${done.spec.elements.length} عنصر، التكلفة التقديرية ${fmt(done.spec.cost.total, done.spec.cost.currency)}.${done.warnings.length ? `\n${done.warnings[0]}` : ""}\nتقدر تضغط على أي عنصر في الـ 3D وتعدّله، أو تطلب مني تغييرات وتبني تاني.`,
            `✓ Booth built: ${done.spec.elements.length} elements, estimated cost ${fmt(done.spec.cost.total, done.spec.cost.currency)}.${done.warnings.length ? `\n${done.warnings[0]}` : ""}\nClick any element in 3D to edit it, or ask me for changes and build again.`,
          ),
        },
      ]);
    } catch (e) {
      notify(`${t("فشل البناء", "Build failed")}: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBuilding(false);
    }
  }

  /** 3 بدائل (اقتصادي / متوازن / فاخر) بالتوازي للمقارنة */
  async function buildVariants() {
    const inp = validInput();
    if (!inp) return;
    const list: Variant[] = VARIANT_TIERS.map((tier) => ({ tier, input: { ...tierInput(inp, tier), lang }, status: "loading" }));
    setVariants(list);
    setVariantsBusy(true);
    setTab("variants");
    setPane("design");
    window.setTimeout(() => document.getElementById("bottom")?.scrollIntoView({ behavior: "smooth" }), 50);
    const patch = (tier: Tier, p: Partial<Variant>) => setVariants((vs) => vs.map((v) => (v.tier === tier ? { ...v, ...p } : v)));
    await Promise.all(
      list.map(async (v) => {
        try {
          const r = await generateOnce(v.input, (m) => patch(v.tier, { log: m }));
          patch(v.tier, { status: "done", result: r });
        } catch (e) {
          patch(v.tier, { status: "error", error: e instanceof Error ? e.message : String(e) });
        }
      }),
    );
    setVariantsBusy(false);
    notify(t("البدائل جاهزة للمقارنة", "Variants are ready to compare"));
  }

  function openVariant(v: Variant) {
    if (!v.result) return;
    applyResult(v.result, v.input, `${t("بديل", "Variant")} ${tiers[v.tier].label} · ${v.result.source === "ai" ? v.result.model : t("محلي", "local")}`);
    setInput(v.input);
    notify(t(`تم فتح البديل ${tiers[v.tier].label}`, `Opened the ${tiers[v.tier].label} variant`));
  }

  /* ---------------- استيراد الهوية من موقع الشركة ---------------- */
  async function importBrand(url: string): Promise<{ patch: Partial<BoothInput>; logo: boolean } | null> {
    try {
      const res = await fetch("/api/brand", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ url, lang }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      const patch: Partial<BoothInput> = {};
      if (j.companyName) patch.companyName = String(j.companyName).slice(0, 80);
      if (j.tagline) patch.tagline = String(j.tagline).slice(0, 120);
      if (j.colors) patch.colors = j.colors;
      const changed = Object.keys(patch);
      setInput((cur) => ({ ...cur, ...patch }));
      if (isSafeImageDataUrl(j.logo)) setLogo(j.logo);
      setFlash(new Set(changed));
      window.setTimeout(() => setFlash(new Set()), 2200);
      setSideTab("brief");
      notify(t(`تم استيراد هوية ${j.companyName || "الشركة"}${j.logo ? " مع اللوجو" : ""}`, `Imported the brand of ${j.companyName || "the company"}${j.logo ? " with logo" : ""}`));
      return { patch, logo: !!j.logo };
    } catch (e) {
      notify(`${t("تعذّر الاستيراد", "Import failed")}: ${e instanceof Error ? e.message : e}`);
      return null;
    }
  }

  /* ---------------- المشاركة والتصدير ---------------- */
  async function share() {
    try {
      const code = await encodeProject({ input: resultInput, result, review });
      const url = `${location.origin}${location.pathname}#p=${code}`;
      await navigator.clipboard.writeText(url).catch(() => {});
      notify(url.length > 60000 ? t("الرابط طويل جداً — استخدم حزمة المشروع بدلاً منه", "The link is too long — use the project package instead") : t("تم نسخ رابط المشاركة", "Share link copied"));
    } catch {
      notify(t("المتصفح ده مش بيدعم إنشاء الرابط", "This browser cannot create the link"));
    }
  }

  const slug = (resultInput.companyName.replace(/[^\p{L}\p{N}]+/gu, "-") || "booth").slice(0, 40);
  const snapshots = () => (["iso", "iso2", "front", "top"] as const).map((name) => ({ name: `view-${name}`, dataUrl: viewer.current!.snapshot(name) }));
  async function run(label: string, fn: () => Promise<void> | void) {
    setExporting(label);
    try {
      await new Promise((r) => setTimeout(r, 30));
      await fn();
    } catch (e) {
      notify(`${t("فشل التصدير", "Export failed")}: ${e instanceof Error ? e.message : e}`);
    } finally {
      setExporting(null);
    }
  }
  /** ملف العرض: بيفتح في تبويب جديد جاهز للطباعة / الحفظ PDF */
  function openProposal(pl: ProposalLang) {
    const w = window.open("", "_blank");
    try {
      // الصور الواقعية (لو موجودة) بتدخل ملف العرض قبل لقطات الـ 3D
      const images = [...renders.slice(0, 2).map((r, i) => ({ name: `render-${i + 1}`, dataUrl: r.url })), ...snapshots()];
      const html = proposalHtml({ spec, input: resultInput, result, images, logo, lang: pl, autoPrint: false });
      const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      if (w) w.location.href = url;
      else downloadBlob(new Blob([html], { type: "text/html" }), `${slug}-proposal-${pl}.html`);
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      w?.close();
      notify(`${t("تعذّر إنشاء ملف العرض", "Could not create the proposal")}: ${e instanceof Error ? e.message : e}`);
    }
  }

  /* ---------------- صور واقعية بالذكاء الاصطناعي (muse-image-1.0) ---------------- */
  async function makeRender() {
    const v = viewer.current;
    if (!v || renderBusy) return;
    setRenderBusy(true);
    try {
      // لقطة نضيفة بدون خطوط المقاسات والمجسم البشري
      const image = v.snapshot(renderView === "current" ? undefined : renderView, 1536, 1024, { clean: true, format: "jpeg" });
      const cfg = settings.configs.meta;
      const res = await fetch("/api/render", {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({
          lang,
          image,
          mood: renderMood,
          apiKey: cfg.apiKey || undefined,
          booth: {
            companyName: resultInput.companyName,
            industry: resultInput.industry,
            eventName: resultInput.eventName,
            boothType: resultInput.boothType,
            style: resultInput.style,
            width: spec.footprint.width,
            depth: spec.footprint.depth,
            height: spec.footprint.maxHeight,
            colors: resultInput.colors,
          },
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || typeof j.image !== "string" || !/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(j.image)) throw new Error(j.error || `HTTP ${res.status}`);
      const shot = { id: uid(), url: j.image as string, mood: renderMood, at: timeLabel(lang) };
      setRenders((r) => [shot, ...r].slice(0, 8));
      setRenderOpen(shot);
      notify(t("الصورة الواقعية جاهزة", "Realistic render ready"));
    } catch (e) {
      notify(`${t("تعذّر إنشاء الصورة", "Render failed")}: ${e instanceof Error ? e.message : e}`);
    } finally {
      setRenderBusy(false);
    }
  }
  const renderExt = (u: string) => (u.startsWith("data:image/png") ? "png" : u.startsWith("data:image/jpeg") ? "jpg" : "webp");
  const saveRender = (r: RenderShot) =>
    fetch(r.url)
      .then((x) => x.blob())
      .then((b) => downloadBlob(b, `${slug}-render-${r.mood}-${r.id}.${renderExt(r.url)}`));
  const downloads: { icon: string; label: string; desc: string; act: () => Promise<void> | void; main?: boolean }[] = [
    {
      icon: "layers",
      label: t("حزمة المشروع الكاملة", "Full project package"),
      desc: t("3D + تصنيع + طباعة + تكلفة + صور (ZIP)", "3D + fabrication + print + cost + images (ZIP)"),
      main: true,
      act: async () => {
        const booth = viewer.current?.getBooth();
        if (!booth) throw new Error(t("العارض غير جاهز", "The viewer is not ready"));
        const { buildProjectZip } = await exporters();
        const blob = await buildProjectZip({ result, input: resultInput, booth, logoDataUrl: logo, snapshots: snapshots() }, (m) => setExporting(m), lang);
        downloadBlob(blob, `${slug}-booth-project.zip`);
      },
    },
    { icon: "elevation", label: t("الواجهات DXF", "Elevations DXF"), desc: t("4 واجهات بالمليمتر", "4 elevations in millimetres"), act: () => downloadBlob(new Blob([elevationsDxf(spec, lang)], { type: "application/dxf" }), `${slug}-elevations.dxf`) },
    { icon: "cube", label: t("نموذج GLB", "GLB model"), desc: t("Blender · SketchUp · ويب", "Blender · SketchUp · Web"), act: async () => downloadBlob(new Blob([await (await exporters()).exportGlb(viewer.current!.getBooth()!)], { type: "model/gltf-binary" }), `${slug}-booth.glb`) },
    { icon: "cube", label: t("STL ماكيت 1:50", "STL 1:50 scale model"), desc: t("للطابعة ثلاثية الأبعاد", "For 3D printing"), act: async () => downloadBlob(new Blob([(await exporters()).exportStl(viewer.current!.getBooth()!, 1 / 50).buffer as ArrayBuffer], { type: "model/stl" }), `${slug}-booth-1-50.stl`) },
    { icon: "plan", label: t("مخطط DXF", "Floor plan DXF"), desc: t("AutoCAD بالمليمتر", "AutoCAD, millimetres"), act: () => downloadBlob(new Blob([floorPlanDxf(spec)], { type: "application/dxf" }), `${slug}-floor-plan.dxf`) },
    { icon: "file", label: t("قائمة التكلفة CSV", "Bill of materials CSV"), desc: "Excel", act: () => downloadBlob(new Blob([bomCsv(spec, lang)], { type: "text/csv" }), `${slug}-bom.csv`) },
    { icon: "file", label: t("تقرير التكلفة", "Cost report"), desc: t("HTML قابل للطباعة PDF", "Printable HTML / PDF"), act: () => downloadBlob(new Blob([reportHtml(spec, resultInput, result, snapshots().slice(0, 2), lang)], { type: "text/html" }), `${slug}-cost-summary.html`) },
    {
      icon: "video",
      label: t("فيديو جولة", "Walkthrough video"),
      desc: t("لفة حوالين البوث ودخول (WebM ‏14 ث)", "Orbit and walk-in (WebM, 14 s)"),
      act: async () => {
        const blob = await viewer.current!.recordTour((p) => setExporting(`${t("تسجيل الفيديو", "Recording video")} ${Math.round(p * 100)}%`));
        downloadBlob(blob, `${slug}-walkthrough.${blob.type.includes("mp4") ? "mp4" : "webm"}`);
      },
    },
    { icon: "image", label: t("صور المناظير", "3D view images"), desc: "PNG 1600×1000", act: () => snapshots().forEach((s, i) => setTimeout(() => fetch(s.dataUrl).then((r) => r.blob()).then((b) => downloadBlob(b, `${slug}-${s.name}.png`)), i * 300)) },
  ];
  const prints = useMemo(() => printFiles(spec, { companyName: resultInput.companyName, tagline: resultInput.tagline, logoDataUrl: logo }), [spec, resultInput, logo]);
  const planSvg = useMemo(() => floorPlanSvg(spec, lang), [spec, lang]);
  const elevSvgs = useMemo(() => (planView === "elevations" ? ELEVATION_SIDES.map((sd) => ({ side: sd, svg: elevationSvg(spec, sd, { lang }) })) : []), [spec, planView, lang]);
  const fit = (svg: string) => svg.replace(/<\?xml[^>]*\?>\s*/, "").replace(/<svg ([^>]*?)width="[\d.]+" height="[\d.]+"/, '<svg $1width="100%"');

  const analysis = useMemo(() => analyzeDesign(spec, resultInput, lang), [spec, resultInput, lang]);
  const compareCols = useMemo(
    () => variants.flatMap((v) => (v.result ? [{ key: v.tier, label: tiers[v.tier].label, spec: v.result.spec, input: v.input }] : [])),
    [variants, tiers],
  );
  const heatSvg = useMemo(() => (tab === "analysis" ? heatmapSvg(spec, analysis, lang) : ""), [tab, spec, analysis, lang]);
  const modelLabel = providerLabel(settings, serverKeys, lang);
  const area = r2(spec.footprint.width * spec.footprint.depth);

  return (
    <div className="studio" data-pane={pane} data-tour={tourPane ?? undefined}>
      <header className="topbar">
        <div className="brand">
          <span className="mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M4 18 12 22l8-4V8l-8-4-8 4z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="M4 8l8 4 8-4M12 12v10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            </svg>
          </span>
          <b>Booth AI</b>
        </div>
        <div className="project">
          <span className="project-name">{resultInput.companyName}</span>
          <span className="project-meta">
            {spec.footprint.width}×{spec.footprint.depth} {t("م", "m")} · {area} {t("م²", "m²")} · {result.source === "ai" ? "AI" : t("محلي", "Local")}
            {review.status !== "draft" && ` · ${reviewLabels[review.status]}`}
          </span>
        </div>
        <div className="actions">
          <button className="icon-btn hide-xs" onClick={undo} disabled={!past.length} title={t("تراجع (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("تراجع", "Undo")}>
            <Icon name="undo" />
          </button>
          <button className="icon-btn hide-xs" onClick={redo} disabled={!future.length} title={t("إعادة (Ctrl+Shift+Z)", "Redo (Ctrl+Shift+Z)")} aria-label={t("إعادة", "Redo")}>
            <Icon name="redo" />
          </button>
          <span className="divider hide-xs" />
          <button className="btn ghost hide-sm" onClick={share}>
            <Icon name="link" /> {t("مشاركة", "Share")}
          </button>
          <button
            className="btn ghost hide-sm"
            onClick={() => {
              setTab("files");
              setPane("design");
              document.getElementById("bottom")?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            <Icon name="download" /> {t("تصدير", "Export")}
          </button>
          <button className="btn ghost ar-btn" onClick={() => setArOpen(true)} title={t("شوف البوث في مكانك بالواقع المعزز", "See the booth in your space with AR")}>
            <Icon name="ar" /> <span className="hide-sm">AR</span>
          </button>
          <a className="btn ghost" href="/game" title={t("العب سباق الشارات داخل صالة المعرض", "Play Badge Rush inside the exhibition hall")}>
            {t("اللعبة", "Game")}
          </a>
          <button className="btn ghost hide-sm" onClick={() => openProposal(lang)} title={t("ملف عرض للعميل جاهز للطباعة PDF", "Client proposal, ready to print as PDF")}>
            <Icon name="presentation" /> {t("ملف العرض", "Proposal")}
          </button>
          <button
            className="lang-btn"
            onClick={() => setLang(lang === "ar" ? "en" : "ar")}
            title={lang === "ar" ? "Switch to English" : "التبديل إلى العربية"}
            aria-label={lang === "ar" ? "Switch to English" : "التبديل إلى العربية"}
            lang={lang === "ar" ? "en" : "ar"}
          >
            {lang === "ar" ? "EN" : "ع"}
          </button>
          <button className="icon-btn" onClick={() => setSettingsOpen(true)} title={t("الإعدادات", "Settings")} aria-label={t("الإعدادات", "Settings")}>
            <Icon name="settings" />
          </button>
          <button className="btn primary build-btn" onClick={() => build()} disabled={building} aria-label={t("ابني البوث", "Build booth")}>
            <Icon name="sparkles" /> <span className="build-label">{building ? t("جاري البناء…", "Building…") : t("ابني البوث", "Build booth")}</span>
          </button>
        </div>
      </header>

      <nav className="pane-nav">
        {(
          [
            ["chat", "chat", t("المساعد", "Assistant")],
            ["design", "cube", t("التصميم", "Design")],
            ["brief", "layers", selected ? t("العنصر", "Element") : t("البيانات", "Brief")],
          ] as [Pane, string, string][]
        ).map(([p, ic, l]) => (
          <button key={p} className={pane === p ? "on" : ""} onClick={() => setPane(p)}>
            <Icon name={ic} /> {l}
          </button>
        ))}
      </nav>

      <div className="workspace">
        <aside className="col col-chat">
          <ChatPanel
            messages={messages}
            busy={chatBusy}
            modelLabel={modelLabel}
            canBuild={!building}
            onSend={sendChat}
            onSketch={sketchToBooth}
            onBuild={() => build()}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        </aside>

        <main className="col col-main">
          <BoothViewer ref={viewer} spec={spec} brand={brand} selectedId={selectedId} onSelect={select} onMove={(id, x, z) => updateElement(id, { x, z })} busy={building || variantsBusy} busyText={variantsBusy ? t("جاري تصميم 3 بدائل…", "Designing 3 variants…") : buildLog[buildLog.length - 1]} />

          <div className="summary-strip">
            <div className="stat">
              <span>{t("التكلفة التقديرية", "Estimated cost")}</span>
              <b>{fmt(spec.cost.total, spec.cost.currency)}</b>
            </div>
            <div className="stat">
              <span>{t("المساحة", "Area")}</span>
              <b>
                {area} {t("م²", "m²")}
              </b>
            </div>
            <div className="stat">
              <span>{t("العناصر", "Elements")}</span>
              <b>{spec.elements.length}</b>
            </div>
            <div className="stat">
              <span>{t("مدة التنفيذ", "Lead time")}</span>
              <b>
                {spec.timelineDays} {t("يوم", "days")}
              </b>
            </div>
          </div>

          {resultInput.lang !== lang && (
            <div className="notice row">
              <span>{t("محتوى التصميم الحالي بالإنجليزي. ابنيه تاني عشان الأسماء والتكلفة تبقى بالعربي.", "The current design content is in Arabic. Rebuild to get element names and costs in English.")}</span>
              <button className="btn sm" onClick={() => build()} disabled={building}>
                <Icon name="refresh" /> {t("ابني بالعربي", "Rebuild in English")}
              </button>
            </div>
          )}
          <p className="concept" dir="auto">
            {spec.conceptSummary}
          </p>
          {result.warnings.length > 0 && (
            <details className="notice">
              <summary>{t("تنبيهات", "Warnings")} ({result.warnings.length})</summary>
              <ul>
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </details>
          )}

          <section className="bottom" id="bottom">
            <div className="tabs">
              {(
                [
                  ["cost", "coins", t("التكلفة", "Cost")],
                  ["renders", "image", `${t("صور واقعية", "Realistic renders")}${renders.length ? ` (${renders.length})` : ""}`],
                  ["event", "event", t("خطة المعرض", "Event plan")],
                  ["analysis", "chart", `${t("التحليل", "Analysis")} · ${analysis.score}`],
                  ["review", "comment", `${t("المراجعة", "Review")}${review.comments.filter((c) => !c.resolved).length ? ` (${review.comments.filter((c) => !c.resolved).length})` : ""}`],
                  ["variants", "compare", `${t("البدائل", "Variants")}${variants.length ? ` (${variants.filter((v) => v.status === "done").length}/3)` : ""}`],
                  ["elements", "layers", t("المكونات", "Components")],
                  ["plan", "plan", t("المخطط والواجهات", "Plan & elevations")],
                  ["files", "download", t("الملفات", "Files")],
                  ["versions", "history", `${t("الإصدارات", "Versions")}${versions.length ? ` (${versions.length})` : ""}`],
                ] as [BottomTab, string, string][]
              ).map(([k, ic, l]) => (
                <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
                  <Icon name={ic} /> {l}
                </button>
              ))}
            </div>

            {tab === "cost" && (
              <>
                {costStale && (
                  <div className="notice row">
                    <span>{t("التصميم اتعدّل بعد حساب التكلفة.", "The design changed after the cost was calculated.")}</span>
                    <button className="btn sm" onClick={recalcCost}>
                      <Icon name="refresh" /> {t("تحديث التكلفة", "Update cost")}
                    </button>
                  </div>
                )}
                <CostSummary spec={spec} budget={resultInput.budget} />
              </>
            )}

            {tab === "event" && <EventPanel plan={eventPlan} onChange={setEventPlan} spec={spec} input={resultInput} fmt={fmt} capacity={analysis.capacity} />}

            {tab === "renders" && (
              <div className="renders">
                <div className="render-controls">
                  <div className="render-opts">
                    <div className="seg" role="group" aria-label={t("الأجواء", "Mood")}>
                      {(
                        [
                          ["hall", t("صالة المعرض", "Exhibition hall")],
                          ["evening", t("إضاءة مسائية", "Evening lights")],
                          ["closeup", t("من الممر", "From the aisle")],
                        ] as [RenderMood, string][]
                      ).map(([k, l]) => (
                        <button key={k} className={renderMood === k ? "on" : ""} onClick={() => setRenderMood(k)}>
                          {l}
                        </button>
                      ))}
                    </div>
                    <div className="seg" role="group" aria-label={t("زاوية الكاميرا", "Camera angle")}>
                      {(
                        [
                          ["current", t("الزاوية الحالية", "Current view")],
                          ["iso", t("منظور", "Perspective")],
                          ["iso2", t("منظور 2", "Perspective 2")],
                          ["front", t("أمامي", "Front")],
                        ] as ["current" | "iso" | "iso2" | "front", string][]
                      ).map(([k, l]) => (
                        <button key={k} className={renderView === k ? "on" : ""} onClick={() => setRenderView(k)}>
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button className="btn primary" onClick={makeRender} disabled={renderBusy}>
                    <Icon name={renderBusy ? "refresh" : "sparkles"} size={15} className={renderBusy ? "spin" : undefined} /> {renderBusy ? t("جاري التصوير… (حوالي 20 ثانية)", "Rendering… (about 20 s)") : t("اعمل صورة واقعية", "Create realistic render")}
                  </button>
                </div>
                <p className="hint">
                  {t(
                    "بنحوّل لقطة من التصميم لصورة فوتوغرافية واقعية بنفس الشكل والألوان والمقاسات، بنموذج muse-image-1.0 من Meta. الصور بتدخل ملف العرض تلقائياً.",
                    "We turn a snapshot of your design into a photorealistic image with the same layout, colors and proportions using Meta's muse-image-1.0. Renders are added to the proposal automatically.",
                  )}
                </p>
                {renders.length === 0 && !renderBusy ? (
                  <div className="empty-side">
                    <Icon name="image" size={26} />
                    <p>{t("لسه مفيش صور. اختار الأجواء والزاوية واضغط «اعمل صورة واقعية».", "No renders yet. Pick a mood and angle, then press “Create realistic render”.")}</p>
                  </div>
                ) : (
                  <div className="render-grid">
                    {renderBusy && (
                      <div className="render-card loading">
                        <div className="skeleton" />
                      </div>
                    )}
                    {renders.map((r) => (
                      <figure key={r.id} className="render-card">
                        <button className="render-img" onClick={() => setRenderOpen(r)} aria-label={t("تكبير الصورة", "Enlarge image")}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={r.url} alt={t("صورة واقعية للبوث", "Realistic booth render")} loading="lazy" />
                        </button>
                        <figcaption>
                          <span>{r.at}</span>
                          <button className="icon-btn" onClick={() => saveRender(r)} title={t("تنزيل", "Download")} aria-label={t("تنزيل", "Download")}>
                            <Icon name="download" size={15} />
                          </button>
                          <button className="icon-btn" onClick={() => setRenders((x) => x.filter((y) => y.id !== r.id))} title={t("حذف", "Delete")} aria-label={t("حذف", "Delete")}>
                            <Icon name="trash" size={15} />
                          </button>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "elements" && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t("العنصر", "Element")}</th>
                      <th>{t("المقاس م", "Size (m)")}</th>
                      <th>{t("الموضع", "Position")}</th>
                      <th>{t("الخامة", "Material")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {spec.elements.map((e) => (
                      <tr key={e.id} className={e.id === selectedId ? "sel" : ""} onClick={() => e.type !== "platform" && select(e.id)}>
                        <td>
                          <span className="swatch" style={{ background: e.color }} /> <b>{e.label}</b>
                        </td>
                        <td dir="ltr">
                          {e.width} × {e.depth} × {e.height}
                        </td>
                        <td dir="ltr">
                          {e.x}, {e.z}, {e.y} · {e.rotationY}°
                        </td>
                        <td dir="ltr">{e.material}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <h4>{t("ملاحظات التصنيع", "Fabrication notes")}</h4>
                <ul className="plain">
                  {spec.fabricationNotes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
                {result.research.length > 0 && (
                  <>
                    <h4>{t("مصادر الأسعار", "Price sources")}</h4>
                    <ul className="plain small">
                      {result.research.map((r, i) => (
                        <li key={i}>
                          <a href={r.url} target="_blank" rel="noreferrer">
                            {r.title}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}

            {tab === "plan" && (
              <div>
                <div className="seg plan-switch">
                  <button className={planView === "plan" ? "on" : ""} onClick={() => setPlanView("plan")}>
                    {t("مخطط أرضي", "Floor plan")}
                  </button>
                  <button className={planView === "elevations" ? "on" : ""} onClick={() => setPlanView("elevations")}>
                    {t("الواجهات (4)", "Elevations (4)")}
                  </button>
                </div>
                {planView === "plan" ? (
                  <div className="plan-view" dangerouslySetInnerHTML={{ __html: fit(planSvg) }} />
                ) : (
                  <div className="elev-grid">
                    {elevSvgs.map((e) => (
                      <div key={e.side} className="elev-card" title={ELEVATION_LABELS[e.side][lang]} dangerouslySetInnerHTML={{ __html: fit(e.svg) }} />
                    ))}
                  </div>
                )}
                <div className="plan-actions">
                  <button className="btn sm" onClick={() => downloadBlob(new Blob([floorPlanDxf(spec)], { type: "application/dxf" }), `${slug}-floor-plan.dxf`)}>
                    <Icon name="download" size={14} /> {t("المخطط DXF", "Plan DXF")}
                  </button>
                  <button className="btn sm" onClick={() => downloadBlob(new Blob([elevationsDxf(spec, lang)], { type: "application/dxf" }), `${slug}-elevations.dxf`)}>
                    <Icon name="download" size={14} /> {t("الواجهات DXF", "Elevations DXF")}
                  </button>
                  <button
                    className="btn sm"
                    onClick={() => ELEVATION_SIDES.forEach((sd, i) => setTimeout(() => downloadBlob(new Blob([elevationSvg(spec, sd, { lang })], { type: "image/svg+xml" }), `${slug}-elevation-${sd}.svg`), i * 250))}
                  >
                    <Icon name="download" size={14} /> {t("الواجهات SVG", "Elevations SVG")}
                  </button>
                </div>
              </div>
            )}

            {tab === "review" && (
              <div className="review">
                <div className="review-status">
                  <div className="seg">
                    {(Object.keys(reviewLabels) as Review["status"][]).map((k) => (
                      <button key={k} className={review.status === k ? "on" : ""} onClick={() => setReview((r) => ({ ...r, status: k }))}>
                        {k === "approved" && <Icon name="check" size={13} />} {reviewLabels[k]}
                      </button>
                    ))}
                  </div>
                  <input className="reviewer" placeholder={t("اسم المراجع", "Reviewer name")} value={review.reviewer} maxLength={60} onChange={(e) => setReview((r) => ({ ...r, reviewer: e.target.value }))} aria-label={t("اسم المراجع", "Reviewer name")} />
                </div>
                <form
                  className="comment-box"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addComment();
                  }}
                >
                  <span className="comment-target">{selected ? `${t("على", "On")}: ${selected.label}` : t("تعليق عام (أو حدّد عنصر في الـ 3D)", "General comment (or select an element in 3D)")}</span>
                  <div className="input-row">
                    <input value={draftComment} onChange={(e) => setDraftComment(e.target.value)} placeholder={t("مثلاً: كبّر الشاشة، غيّر لون الكاونتر للأسود…", "e.g. make the screen bigger, change the counter to black…")} maxLength={1000} aria-label={t("التعليق", "Comment")} />
                    <button className="btn primary" disabled={!draftComment.trim()}>
                      <Icon name="send" size={14} /> {t("أضف", "Add")}
                    </button>
                  </div>
                </form>
                {review.comments.length === 0 ? (
                  <p className="hint">{t("ابعت رابط المراجعة للعميل أو المدير: يقدر يحط تعليقات على أي عنصر ويوافق، ويرجّعلك الرابط بالتعليقات.", "Send the review link to your client or manager: they can comment on any element and approve, then send the link back with their comments.")}</p>
                ) : (
                  <ul className="comments">
                    {review.comments.map((c) => (
                      <li key={c.id} className={c.resolved ? "resolved" : ""}>
                        <div>
                          <span className="meta">
                            {c.author || t("مراجع", "Reviewer")} · {c.at}
                            {c.elementLabel ? ` · ${c.elementLabel}` : ""}
                          </span>
                          <p>{c.text}</p>
                        </div>
                        <div className="comment-actions">
                          {c.elementId && spec.elements.some((e) => e.id === c.elementId) && (
                            <button className="icon-btn" title={t("حدّد العنصر", "Select element")} aria-label={t("حدّد العنصر", "Select element")} onClick={() => select(c.elementId)}>
                              <Icon name="move" size={15} />
                            </button>
                          )}
                          <button className="icon-btn" title={c.resolved ? t("إعادة فتح", "Reopen") : t("تم", "Resolve")} aria-label={c.resolved ? t("إعادة فتح", "Reopen") : t("تم", "Resolve")} onClick={() => setReview((r) => ({ ...r, comments: r.comments.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x)) }))}>
                            <Icon name={c.resolved ? "undo" : "check"} size={15} />
                          </button>
                          <button className="icon-btn" title={t("حذف", "Delete")} aria-label={t("حذف", "Delete")} onClick={() => setReview((r) => ({ ...r, comments: r.comments.filter((x) => x.id !== c.id) }))}>
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="plan-actions">
                  <button className="btn sm" onClick={share}>
                    <Icon name="link" size={14} /> {t("انسخ رابط المراجعة", "Copy review link")}
                  </button>
                  <button className="btn sm primary" onClick={applyComments} disabled={building || !review.comments.some((c) => !c.resolved)}>
                    <Icon name="sparkles" size={14} /> {t("طبّق التعليقات المفتوحة وابني تاني", "Apply open comments and rebuild")}
                  </button>
                </div>
              </div>
            )}

            {tab === "analysis" && (
              <div className="analysis">
                <div className="analysis-top">
                  <div className={`score-ring ${analysis.score >= 85 ? "good" : analysis.score >= 65 ? "mid" : "low"}`} style={{ ["--p" as string]: analysis.score }}>
                    <b>{analysis.score}</b>
                    <span>{t("من 100", "of 100")}</span>
                  </div>
                  <div className="analysis-sum">
                    <b>{analysis.score >= 85 ? t("تصميم جاهز للتنفيذ", "Ready for production") : analysis.score >= 65 ? t("كويس، ومحتاج لمسات", "Good, needs a few touches") : t("محتاج مراجعة", "Needs review")}</b>
                    <span>
                      {analysis.checks.filter((c) => c.level === "error").length} {t("مشاكل", "issues")} · {analysis.checks.filter((c) => c.level === "warn").length} {t("ملاحظات", "notes")} · {t("رؤية الهوية", "Brand visibility")} {Math.round(analysis.visibility * 100)}%
                    </span>
                    {analysis.checks.some((c) => c.id === "overlap" && c.level === "error") && (
                      <button className="btn sm primary" onClick={fixOverlaps}>
                        <Icon name="sparkles" size={14} /> {t("افصل العناصر المتداخلة", "Separate overlapping elements")}
                      </button>
                    )}
                  </div>
                </div>
                <div className="analysis-grid">
                  <div className="check-groups">
                    {(
                      [
                        ["design", t("تجربة الزائر والهوية", "Visitor experience and brand")],
                        ["build", t("التنفيذ واللوائح", "Buildability and regulations")],
                      ] as const
                    ).map(([g, gl]) => (
                      <div key={g}>
                        <h4 className="check-group">{gl}</h4>
                        <ul className="checks">
                          {analysis.checks
                            .filter((c) => (c.group ?? "design") === g)
                            .map((c) => (
                              <li key={c.id} className={`check-item ${c.level}`}>
                                <span className="dot" aria-hidden="true">{c.level === "ok" ? "✓" : c.level === "info" ? "i" : c.level === "warn" ? "!" : "×"}</span>
                                <div>
                                  <b>{c.title}</b>
                                  <span>{c.detail}</span>
                                  {c.elementIds?.length ? (
                                    <button className="link-btn" onClick={() => select(c.elementIds![0])}>
                                      {t("حدّد العنصر", "Select element")}
                                    </button>
                                  ) : null}
                                </div>
                              </li>
                            ))}
                        </ul>
                      </div>
                    ))}
                    <p className="hint">{t("قواعد عامة شائعة في أدلة العارضين؛ كل معرض له دليله الخاص، فاتأكد من المنظم.", "Common rules from exhibitor manuals — every show has its own, so confirm with the organiser.")}</p>
                  </div>
                  <div className="heat">
                    <div className="heat-head">
                      <b>{t("رؤية اسم الشركة من الممر", "Company name visibility from the aisle")}</b>
                      <span className="legend">
                        <i style={{ background: "#f1d4d1" }} /> {t("مش باين", "Hidden")} <i style={{ background: "rgba(10,10,10,.35)" }} /> {t("باين", "Visible")} <i style={{ background: "#0a0a0a" }} /> {t("باين من كذا مكان", "Visible from several spots")}
                      </span>
                    </div>
                    <div className="heat-svg" dangerouslySetInnerHTML={{ __html: heatSvg }} />
                  </div>
                </div>
              </div>
            )}

            {tab === "variants" && (
              <div>
                <div className="variants-head">
                  <p>{t("نفس الهوية والمقاسات بـ 3 مستويات تكلفة، قارن واختار اللي يناسبك وافتحه في الـ 3D.", "Same brand and size at 3 cost levels — compare, pick the one that fits, and open it in 3D.")}</p>
                  <button className="btn sm primary" onClick={buildVariants} disabled={variantsBusy || building}>
                    <Icon name={variantsBusy ? "refresh" : "compare"} size={14} className={variantsBusy ? "spin" : undefined} /> {variantsBusy ? t("جاري التصميم…", "Designing…") : variants.length ? t("إعادة التصميم", "Redesign") : t("صمّم 3 بدائل", "Design 3 variants")}
                  </button>
                </div>
                {variants.length === 0 ? (
                  <div className="empty-side">
                    <Icon name="compare" size={26} />
                    <p>{t("اضغط «صمّم 3 بدائل» وهنبني تصميم اقتصادي ومتوازن وفاخر بالتوازي للمقارنة.", "Press “Design 3 variants” and we’ll build economy, balanced and premium designs side by side.")}</p>
                  </div>
                ) : (
                  <div className="variants">
                    {variants.map((v) => {
                      const r = v.result;
                      const base = variants.find((x) => x.tier === "balanced")?.result?.spec.cost.total;
                      const isCurrent = !!r && r.spec === result.spec;
                      return (
                        <div key={v.tier} className={`variant ${isCurrent ? "current" : ""}`}>
                          {r ? (
                            <div className="variant-thumb" dangerouslySetInnerHTML={{ __html: fit(floorPlanSvg(r.spec)).replace(/<text[^>]*font-size="22"[^>]*>[\s\S]*?<\/text>/, "") }} />
                          ) : (
                            <div className="variant-thumb loading">
                              {v.status === "loading" ? <div className="skeleton" /> : <Icon name="x" size={22} />}
                              <span>{v.status === "loading" ? v.log ?? t("جاري التصميم…", "Designing…") : v.error}</span>
                            </div>
                          )}
                          <div className="variant-body">
                            <div className="variant-title">
                              <b>{tiers[v.tier].label}</b>
                              <span className="delta">{tiers[v.tier].desc}</span>
                            </div>
                            {r && (
                              <>
                                <div className="variant-price">{fmt(r.spec.cost.total, r.spec.cost.currency)}</div>
                                {base && v.tier !== "balanced" && (
                                  <span className="delta" dir="ltr">
                                    {r.spec.cost.total >= base ? "+" : "−"}
                                    {Math.abs(Math.round(((r.spec.cost.total - base) / base) * 100))}% {t("عن المتوازن", "vs balanced")}
                                  </span>
                                )}
                                <div className="variant-meta">
                                  <span>
                                    {r.spec.elements.length} {t("عنصر", "elements")}
                                  </span>
                                  <span>
                                    {r.spec.timelineDays} {t("يوم", "days")}
                                  </span>
                                  <span>{r.source === "ai" ? r.model : t("محلي", "Local")}</span>
                                  {v.input.features.includes("raised_floor") && <span>{t("أرضية مرفوعة", "Raised floor")}</span>}
                                  {v.input.features.includes("hanging_sign") && <span>{t("يافطة معلقة", "Hanging sign")}</span>}
                                </div>
                                <p className="variant-concept" dir="auto">{r.spec.conceptSummary}</p>
                                <button className={`btn sm ${isCurrent ? "" : "primary"}`} onClick={() => openVariant(v)} disabled={isCurrent}>
                                  {isCurrent ? (
                                    <>
                                      <Icon name="check" size={14} /> {t("معروض الآن", "Showing now")}
                                    </>
                                  ) : (
                                    <>
                                      <Icon name="cube" size={14} /> {t("افتحه في الـ 3D", "Open in 3D")}
                                    </>
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === "variants" && compareCols.length >= 2 && <VariantCompare cols={compareCols} plan={eventPlan} fmt={fmt} />}

            {tab === "files" && (
              <div>
                <div className="downloads">
                  {downloads.map((d) => (
                    <button key={d.label} className={`dl ${d.main ? "main" : ""}`} disabled={!!exporting} onClick={() => run(d.label, d.act)}>
                      <Icon name={d.icon} size={20} />
                      <b>{d.label}</b>
                      <span>{d.desc}</span>
                    </button>
                  ))}
                </div>
                {exporting && <div className="progress-line">{exporting}…</div>}
                <h4>{t("ملف العرض للعميل · 6 صفحات A4", "Client proposal · 6 A4 pages")}</h4>
                <div className="downloads">
                  <button className="dl" onClick={() => openProposal("ar")}>
                    <Icon name="presentation" size={20} />
                    <b>{t("ملف العرض بالعربي", "Proposal (Arabic)")}</b>
                    <span>{t("غلاف، فكرة، مخطط، واجهات، تكلفة، جدول زمني · اطبعه PDF", "Cover, concept, plan, elevations, cost, timeline · print to PDF")}</span>
                  </button>
                  <button className="dl" onClick={() => openProposal("en")}>
                    <Icon name="presentation" size={20} />
                    <b>{t("ملف العرض بالإنجليزي", "Proposal (English)")}</b>
                    <span>{t("نفس الملف بواجهة إنجليزي", "Same document in English")}</span>
                  </button>
                </div>
                <h4>{t("ملفات الطباعة · بالمقاس الحقيقي + نزف 30 مم", "Print files · actual size + 30 mm bleed")}</h4>
                <div className="prints">
                  {prints.map((p) => (
                    <button key={p.name} className="print-card" onClick={() => downloadBlob(new Blob([p.svg], { type: "image/svg+xml" }), p.name)}>
                      <div className="print-thumb" dangerouslySetInnerHTML={{ __html: p.svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, 'width="100%"') }} />
                      <b>{p.label}</b>
                      <span dir="ltr">
                        {p.widthMm} × {p.heightMm} mm · SVG
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {tab === "versions" && (
              <div className="versions">
                {versions.length === 0 && <p className="hint">{t("كل مرة تبني فيها البوث بيتحفظ إصدار هنا تقدر ترجع له.", "Every build is saved here as a version you can go back to.")}</p>}
                {versions.map((v) => (
                  <div key={v.id} className="version">
                    <div>
                      <b>{v.input.companyName}</b>
                      <span>
                        {v.at} · {v.label} · {fmt(v.result.spec.cost.total, v.result.spec.cost.currency)}
                      </span>
                    </div>
                    <button
                      className="btn sm"
                      onClick={() => {
                        setPast((p) => [...p, result.spec]);
                        setResult(v.result);
                        setResultInput(v.input);
                        setInput(v.input);
                        select(null);
                        notify(t("تم استرجاع الإصدار", "Version restored"));
                      }}
                    >
                      {t("استرجاع", "Restore")}
                    </button>
                  </div>
                ))}
                <label className="btn ghost import" htmlFor="import-json">
                  <Icon name="plus" /> {t("استيراد مشروع (booth-project.json)", "Import project (booth-project.json)")}
                </label>
                <input
                  id="import-json"
                  type="file"
                  hidden
                  accept="application/json,.json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    file
                      .text()
                      .then((txt) => {
                        const p = safeProject(JSON.parse(txt));
                        if (!p) throw new Error(t("ملف غير صالح", "Invalid file"));
                        setPast((x) => [...x.slice(-49), result.spec]);
                        setInput(p.input);
                        setResultInput(p.input);
                        setResult(p.result);
                        touched.current = true;
                        notify(t("تم استيراد المشروع", "Project imported"));
                      })
                      .catch((err) => notify(t("تعذّر الاستيراد: ", "Import failed: ") + (err instanceof Error ? err.message : err)));
                    e.target.value = "";
                  }}
                />
              </div>
            )}
          </section>
        </main>

        <aside className="col col-side">
          <div className="side-tabs">
            <button className={sideTab === "brief" ? "on" : ""} onClick={() => setSideTab("brief")}>
              {t("البيانات", "Brief")}
            </button>
            <button className={sideTab === "element" ? "on" : ""} onClick={() => setSideTab("element")}>
              {t("العنصر", "Element")} {selected ? "·" : ""}
            </button>
          </div>
          <div className="side-body">
            {sideTab === "brief" ? (
              <BriefPanel value={input} onChange={setInput} logo={logo} onLogo={(v) => (v === null || isSafeImageDataUrl(v)) && setLogo(v)} flash={flash} onImportBrand={(u) => importBrand(u).then(Boolean)}
                onTemplate={(patch, label) => {
                  // القالب بيغيّر المساحة والمكونات والأسلوب، واسم الشركة والشعار يفضلوا زي ما هم
                  setInput((cur) => ({ ...cur, ...patch }));
                  setFlash(new Set(Object.keys(patch)));
                  window.setTimeout(() => setFlash(new Set()), 2200);
                  notify(t(`تم تطبيق قالب «${label}» — عدّل اللي محتاجه ودوس ابني`, `Applied the “${label}” template — adjust what you need and press Build`));
                }}
              />
            ) : selected ? (
              <Inspector
                element={selected}
                onChange={(p) => updateElement(selected.id, p)}
                onDelete={deleteSelected}
                onDuplicate={duplicateSelected}
                onClose={() => select(null)}
              />
            ) : (
              <div className="library">
                <div className="empty-side compact">
                  <Icon name="move" size={22} />
                  <p>{t("اضغط على أي عنصر في الـ 3D عشان تعدّله، وبعد ما يتحدد اسحبه لمكانه.", "Click any element in 3D to edit it; once selected, drag it into place.")}</p>
                </div>
                <h4>{t("إضافة عنصر", "Add element")}</h4>
                <div className="lib-grid">
                  {libItems.map((it) => (
                    <button key={it.type} onClick={() => addElement(it)} title={`${t("إضافة", "Add")} ${it.label}`}>
                      <span aria-hidden="true">{it.icon}</span>
                      {it.label}
                    </button>
                  ))}
                </div>
                <h4>{t("كتالوج الإيجار", "Rental catalogue")}</h4>
                <p className="hint">{t("قطع جاهزة بسعر يومي شامل التوصيل، أوفر وأسرع من التصنيع وبصمتها أقل.", "Ready-made pieces at a daily rate incl. delivery — cheaper, faster and lower-carbon than custom builds.")}</p>
                <div className="rent-grid">
                  {RENTALS.map((r) => {
                    const pr = usdToLocal(r.usdPerDay, resultInput);
                    return (
                      <button key={r.key} onClick={() => addRental(r)} title={`${t("إضافة", "Add")} ${rentalLabel(r, lang)}`}>
                        <span aria-hidden="true">{r.icon}</span>
                        <b>{rentalLabel(r, lang)}</b>
                        <small dir="ltr">
                          {fmt(pr.value, pr.currency)} / {t("يوم", "day")}
                        </small>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div className="side-foot">
            <button className="btn primary block" onClick={() => build()} disabled={building}>
              <Icon name="sparkles" /> {building ? t("جاري البناء…", "Building…") : t("ابني البوث بالذكاء الاصطناعي", "Build the booth with AI")}
            </button>
            <button className="btn ghost block side-variants" onClick={buildVariants} disabled={variantsBusy || building}>
              <Icon name="compare" /> {variantsBusy ? t("جاري تصميم البدائل…", "Designing variants…") : t("أو صمّم 3 بدائل للمقارنة", "Or design 3 variants to compare")}
            </button>
          </div>
        </aside>
      </div>

      <Tour onStep={onTourStep} />
      {arOpen && <ArDialog open={arOpen} onClose={() => setArOpen(false)} getBooth={() => viewer.current?.getBooth() ?? null} onShareLink={share} />}
      <SettingsDialog open={settingsOpen} value={settings} serverKeys={serverKeys} onClose={() => setSettingsOpen(false)} onSave={saveSettings} />
      {renderOpen && (
        <div className="modal-backdrop lightbox" onClick={() => setRenderOpen(null)}>
          <figure className="lightbox-fig" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={renderOpen.url} alt={t("صورة واقعية للبوث", "Realistic booth render")} />
            <figcaption>
              <button className="btn sm" onClick={() => saveRender(renderOpen)}>
                <Icon name="download" size={14} /> {t("تنزيل", "Download")}
              </button>
              <button className="btn sm ghost" onClick={() => setRenderOpen(null)}>
                <Icon name="x" size={14} /> {t("إغلاق", "Close")}
              </button>
            </figcaption>
          </figure>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
