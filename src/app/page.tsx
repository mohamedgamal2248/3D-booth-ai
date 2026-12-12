"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BriefPanel } from "@/components/BriefPanel";
import { ChatPanel, type UiMessage } from "@/components/ChatPanel";
import { CostSummary } from "@/components/CostSummary";
import { Icon } from "@/components/Icon";
import { Inspector } from "@/components/Inspector";
import { DEFAULT_SETTINGS, SettingsDialog, providerLabel, providerPayload, type AiSettings } from "@/components/SettingsDialog";
import type { BoothViewerHandle } from "@/components/BoothViewer";
import type { AiProvider } from "@/lib/ai/types";
import { estimateCost } from "@/lib/cost";
import { floorPlanDxf, floorPlanSvg, printFiles } from "@/lib/export/drawings";
import { buildProjectZip, downloadBlob, exportGlb, exportStl } from "@/lib/export/package";
import { bomCsv, formatMoney, reportHtml } from "@/lib/export/report";
import { generateRulesSpec } from "@/lib/generator";
import { BoothInputSchema, type BoothElement, type BoothInput, type BoothSpec, type GenerationResult } from "@/lib/schema";
import { decodeProject, encodeProject } from "@/lib/share";
import type { BrandAssets } from "@/lib/three/textures";

const BoothViewer = dynamic(() => import("@/components/BoothViewer").then((m) => m.BoothViewer), {
  ssr: false,
  loading: () => (
    <div className="viewer loading">
      <div className="pulse" />
    </div>
  ),
});

const DEFAULT_INPUT: BoothInput = {
  companyName: "Nova Tech",
  tagline: "Smart solutions for a better future",
  industry: "تكنولوجيا",
  colors: { primary: "#111111", secondary: "#f5f5f5", accent: "#8a8a8a" },
  width: 6,
  depth: 4,
  height: 4,
  boothType: "corner",
  style: "modern",
  features: ["reception_counter", "screens", "storage_room", "meeting_area", "hanging_sign", "lightbox", "plants", "spotlights", "brochure_stand"],
  screensCount: 2,
  visitorsCapacity: 12,
  country: "Egypt",
  city: "القاهرة",
  eventName: "",
  eventDays: 3,
  budget: 0,
  currency: "",
  notes: "",
};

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
const timeLabel = () => new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });

type BottomTab = "cost" | "elements" | "plan" | "files" | "versions";
type Pane = "chat" | "design" | "brief";

export default function Studio() {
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
        const p = await decodeProject(hash);
        if (p) {
          const inp = BoothInputSchema.parse(p.input);
          setInput(inp);
          setResultInput(inp);
          setResult(p.result);
          notify("تم فتح المشروع المشارك");
          history.replaceState(null, "", location.pathname);
          setLoaded(true);
          return;
        }
      }
      try {
        const saved = JSON.parse(localStorage.getItem(LS_PROJECT) || "null");
        if (saved?.result?.spec?.elements) {
          const inp = BoothInputSchema.parse(saved.input);
          setInput(inp);
          setResultInput(BoothInputSchema.parse(saved.resultInput ?? saved.input));
          setResult(saved.result);
          setMessages(saved.messages ?? []);
          setVersions(saved.versions ?? []);
          if (saved.logo) setLogo(saved.logo);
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
        };
        localStorage.setItem(LS_PROJECT, JSON.stringify(data));
      } catch {
        /* المساحة ممتلئة: نتجاهل */
      }
    }, 600);
    return () => window.clearTimeout(t);
  }, [loaded, input, resultInput, result, messages, versions, logo]);

  useEffect(() => {
    if (!logo) return setLogoImg(null);
    const img = new Image();
    img.onload = () => setLogoImg(img);
    img.src = logo;
  }, [logo]);

  const brand: BrandAssets = useMemo(() => ({ companyName: resultInput.companyName, tagline: resultInput.tagline, logo: logoImg }), [resultInput.companyName, resultInput.tagline, logoImg]);

  const saveSettings = (s: AiSettings) => {
    setSettings(s);
    setSettingsOpen(false);
    const toStore = s.remember ? s : { ...s, configs: Object.fromEntries(Object.entries(s.configs).map(([k, c]) => [k, { ...c, apiKey: "" }])) };
    localStorage.setItem(LS_SETTINGS, JSON.stringify(toStore));
    notify("تم حفظ الإعدادات");
  };

  /* ---------------- التعديل على التصميم (مع تراجع/إعادة) ---------------- */
  const commitSpec = useCallback(
    (next: BoothSpec) => {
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
          n.x = Math.min(Math.max(n.x, -W / 2), W / 2);
          n.z = Math.min(Math.max(n.z, -D / 2), D / 2);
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
    commitSpec({ ...spec, elements: [...spec.elements, { ...selected, id, label: selected.label + " (نسخة)", x: r2(selected.x + 0.3), z: r2(selected.z + 0.3) }] });
    setSelectedId(id);
  };
  const recalcCost = () => {
    commitSpec({ ...spec, cost: estimateCost(spec.elements, resultInput) });
    setCostStale(false);
    notify("تم تحديث التكلفة حسب التعديلات");
  };

  // اختصارات الكيبورد
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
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
  async function sendChat(text: string, images: string[]) {
    const userMsg: UiMessage = { id: uid(), role: "user", text, images };
    const next = [...messages, userMsg];
    setMessages(next);
    setChatBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brief: input,
          provider: providerPayload(settings),
          messages: next.filter((m) => !m.error).slice(-20).map((m) => ({ role: m.role, text: m.text, images: m.images })),
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setInput(j.brief);
      if (j.changed?.length) {
        setFlash(new Set(j.changed));
        window.setTimeout(() => setFlash(new Set()), 2200);
        setSideTab("brief");
      }
      // أول صورة مع لوجو → استخدمها كلوجو لو مفيش
      if (images.length && !logo && /لوجو|شعار|logo/i.test(text)) setLogo(images[0]);
      setMessages((m) => [...m, { id: uid(), role: "assistant", text: j.reply, changed: j.changed }]);
    } catch (e) {
      setMessages((m) => [...m, { id: uid(), role: "assistant", text: `حصلت مشكلة: ${e instanceof Error ? e.message : e}`, error: true }]);
    } finally {
      setChatBusy(false);
    }
  }

  /* ---------------- البناء ---------------- */
  async function build() {
    const parsed = BoothInputSchema.safeParse(input);
    if (!parsed.success) {
      notify("راجع البيانات: " + parsed.error.issues.map((i) => i.path.join(".")).join("، "));
      return;
    }
    setBuilding(true);
    setBuildLog(["بدء البناء…"]);
    setPane("design");
    select(null);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: parsed.data, provider: providerPayload(settings) }),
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
          if (ev.type === "status") setBuildLog((l) => [...l, ev.message]);
          else if (ev.type === "result") final = ev.result;
          else if (ev.type === "error") throw new Error(ev.message);
        }
      }
      if (!final) throw new Error("لم يصل التصميم");
      const done = final;
      setPast((p) => [...p.slice(-49), result.spec]);
      setFuture([]);
      setResult(done);
      setResultInput(parsed.data);
      setCostStale(false);
      setVersions((v) => [{ id: uid(), at: timeLabel(), label: `${parsed.data.width}×${parsed.data.depth} · ${done.source === "ai" ? done.model : "محلي"}`, input: parsed.data, result: done }, ...v].slice(0, 12));
      setMessages((m) => [
        ...m,
        {
          id: uid(),
          role: "assistant",
          text: `✓ البوث اتبنى: ${done.spec.elements.length} عنصر، التكلفة التقديرية ${formatMoney(done.spec.cost.total, done.spec.cost.currency)}.${done.warnings.length ? `\n${done.warnings[0]}` : ""}\nتقدر تضغط على أي عنصر في الـ 3D وتعدّله، أو تطلب مني تغييرات وتبني تاني.`,
        },
      ]);
    } catch (e) {
      notify(`فشل البناء: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBuilding(false);
    }
  }

  /* ---------------- المشاركة والتصدير ---------------- */
  async function share() {
    try {
      const code = await encodeProject({ input: resultInput, result });
      const url = `${location.origin}${location.pathname}#p=${code}`;
      await navigator.clipboard.writeText(url).catch(() => {});
      notify(url.length > 60000 ? "الرابط طويل جداً — استخدم حزمة المشروع بدلاً منه" : "تم نسخ رابط المشاركة");
    } catch {
      notify("المتصفح ده مش بيدعم إنشاء الرابط");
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
      notify(`فشل التصدير: ${e instanceof Error ? e.message : e}`);
    } finally {
      setExporting(null);
    }
  }
  const downloads: { icon: string; label: string; desc: string; act: () => Promise<void> | void; main?: boolean }[] = [
    {
      icon: "layers",
      label: "حزمة المشروع الكاملة",
      desc: "3D + تصنيع + طباعة + تكلفة + صور (ZIP)",
      main: true,
      act: async () => {
        const booth = viewer.current?.getBooth();
        if (!booth) throw new Error("العارض غير جاهز");
        const blob = await buildProjectZip({ result, input: resultInput, booth, logoDataUrl: logo, snapshots: snapshots() }, (m) => setExporting(m));
        downloadBlob(blob, `${slug}-booth-project.zip`);
      },
    },
    { icon: "cube", label: "نموذج GLB", desc: "Blender · SketchUp · ويب", act: async () => downloadBlob(new Blob([await exportGlb(viewer.current!.getBooth()!)], { type: "model/gltf-binary" }), `${slug}-booth.glb`) },
    { icon: "cube", label: "STL ماكيت 1:50", desc: "للطابعة ثلاثية الأبعاد", act: () => downloadBlob(new Blob([exportStl(viewer.current!.getBooth()!, 1 / 50).buffer as ArrayBuffer], { type: "model/stl" }), `${slug}-booth-1-50.stl`) },
    { icon: "plan", label: "مخطط DXF", desc: "AutoCAD بالمليمتر", act: () => downloadBlob(new Blob([floorPlanDxf(spec)], { type: "application/dxf" }), `${slug}-floor-plan.dxf`) },
    { icon: "file", label: "قائمة التكلفة CSV", desc: "Excel", act: () => downloadBlob(new Blob([bomCsv(spec)], { type: "text/csv" }), `${slug}-bom.csv`) },
    { icon: "file", label: "تقرير التكلفة", desc: "HTML قابل للطباعة PDF", act: () => downloadBlob(new Blob([reportHtml(spec, resultInput, result, snapshots().slice(0, 2))], { type: "text/html" }), `${slug}-cost-summary.html`) },
    { icon: "image", label: "صور المناظير", desc: "PNG 1600×1000", act: () => snapshots().forEach((s, i) => setTimeout(() => fetch(s.dataUrl).then((r) => r.blob()).then((b) => downloadBlob(b, `${slug}-${s.name}.png`)), i * 300)) },
  ];
  const prints = useMemo(() => printFiles(spec, { companyName: resultInput.companyName, tagline: resultInput.tagline, logoDataUrl: logo }), [spec, resultInput, logo]);
  const planSvg = useMemo(() => floorPlanSvg(spec), [spec]);

  const modelLabel = providerLabel(settings, serverKeys);
  const area = r2(spec.footprint.width * spec.footprint.depth);

  return (
    <div className="studio" data-pane={pane}>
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
            {spec.footprint.width}×{spec.footprint.depth} م · {area} م² · {result.source === "ai" ? "AI" : "محلي"}
          </span>
        </div>
        <div className="actions">
          <button className="icon-btn" onClick={undo} disabled={!past.length} title="تراجع (Ctrl+Z)" aria-label="تراجع">
            <Icon name="undo" />
          </button>
          <button className="icon-btn" onClick={redo} disabled={!future.length} title="إعادة (Ctrl+Shift+Z)" aria-label="إعادة">
            <Icon name="redo" />
          </button>
          <span className="divider" />
          <button className="btn ghost hide-sm" onClick={share}>
            <Icon name="link" /> مشاركة
          </button>
          <button
            className="btn ghost hide-sm"
            onClick={() => {
              setTab("files");
              setPane("design");
              document.getElementById("bottom")?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            <Icon name="download" /> تصدير
          </button>
          <button className="icon-btn" onClick={() => setSettingsOpen(true)} title="الإعدادات" aria-label="الإعدادات">
            <Icon name="settings" />
          </button>
          <button className="btn primary" onClick={build} disabled={building}>
            <Icon name="sparkles" /> {building ? "جاري البناء…" : "ابني البوث"}
          </button>
        </div>
      </header>

      <nav className="pane-nav">
        {(
          [
            ["chat", "chat", "المساعد"],
            ["design", "cube", "التصميم"],
            ["brief", "layers", selected ? "العنصر" : "البيانات"],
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
            onBuild={build}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        </aside>

        <main className="col col-main">
          <BoothViewer ref={viewer} spec={spec} brand={brand} selectedId={selectedId} onSelect={select} busy={building} busyText={buildLog[buildLog.length - 1]} />

          <div className="summary-strip">
            <div className="stat">
              <span>التكلفة التقديرية</span>
              <b>{formatMoney(spec.cost.total, spec.cost.currency)}</b>
            </div>
            <div className="stat">
              <span>المساحة</span>
              <b>{area} م²</b>
            </div>
            <div className="stat">
              <span>العناصر</span>
              <b>{spec.elements.length}</b>
            </div>
            <div className="stat">
              <span>مدة التنفيذ</span>
              <b>{spec.timelineDays} يوم</b>
            </div>
          </div>

          <p className="concept">{spec.conceptSummary}</p>
          {result.warnings.length > 0 && (
            <details className="notice">
              <summary>تنبيهات ({result.warnings.length})</summary>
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
                  ["cost", "coins", "التكلفة"],
                  ["elements", "layers", "المكونات"],
                  ["plan", "plan", "المخطط 2D"],
                  ["files", "download", "الملفات"],
                  ["versions", "history", `الإصدارات${versions.length ? ` (${versions.length})` : ""}`],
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
                    <span>التصميم اتعدّل بعد حساب التكلفة.</span>
                    <button className="btn sm" onClick={recalcCost}>
                      <Icon name="refresh" /> تحديث التكلفة
                    </button>
                  </div>
                )}
                <CostSummary spec={spec} budget={resultInput.budget} />
              </>
            )}

            {tab === "elements" && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>العنصر</th>
                      <th>المقاس م</th>
                      <th>الموضع</th>
                      <th>الخامة</th>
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
                <h4>ملاحظات التصنيع</h4>
                <ul className="plain">
                  {spec.fabricationNotes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
                {result.research.length > 0 && (
                  <>
                    <h4>مصادر الأسعار</h4>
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

            {tab === "plan" && <div className="plan-view" dangerouslySetInnerHTML={{ __html: planSvg.replace(/<svg ([^>]*?)width="[\d.]+" height="[\d.]+"/, '<svg $1width="100%"') }} />}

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
                <h4>ملفات الطباعة · بالمقاس الحقيقي + نزف 30 مم</h4>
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
                {versions.length === 0 && <p className="hint">كل مرة تبني فيها البوث بيتحفظ إصدار هنا تقدر ترجع له.</p>}
                {versions.map((v) => (
                  <div key={v.id} className="version">
                    <div>
                      <b>{v.input.companyName}</b>
                      <span>
                        {v.at} · {v.label} · {formatMoney(v.result.spec.cost.total, v.result.spec.cost.currency)}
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
                        notify("تم استرجاع الإصدار");
                      }}
                    >
                      استرجاع
                    </button>
                  </div>
                ))}
                <label className="btn ghost import" htmlFor="import-json">
                  <Icon name="plus" /> استيراد مشروع (booth-project.json)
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
                      .then((t) => {
                        const j = JSON.parse(t);
                        const inp = BoothInputSchema.parse(j.input);
                        if (!j.result?.spec?.elements) throw new Error("ملف غير صالح");
                        setInput(inp);
                        setResultInput(inp);
                        setResult({ warnings: [], research: [], source: "rules", ...j.result });
                        notify("تم استيراد المشروع");
                      })
                      .catch((err) => notify("تعذّر الاستيراد: " + (err instanceof Error ? err.message : err)));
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
              البيانات
            </button>
            <button className={sideTab === "element" ? "on" : ""} onClick={() => setSideTab("element")}>
              العنصر {selected ? "·" : ""}
            </button>
          </div>
          <div className="side-body">
            {sideTab === "brief" ? (
              <BriefPanel value={input} onChange={setInput} logo={logo} onLogo={setLogo} flash={flash} />
            ) : selected ? (
              <Inspector
                element={selected}
                onChange={(p) => updateElement(selected.id, p)}
                onDelete={deleteSelected}
                onDuplicate={duplicateSelected}
                onClose={() => select(null)}
              />
            ) : (
              <div className="empty-side">
                <Icon name="move" size={26} />
                <p>اضغط على أي عنصر في التصميم الثلاثي عشان تعدّل مقاسه ومكانه ولونه وخامته.</p>
              </div>
            )}
          </div>
          <div className="side-foot">
            <button className="btn primary block" onClick={build} disabled={building}>
              <Icon name="sparkles" /> {building ? "جاري البناء…" : "ابني البوث بالذكاء الاصطناعي"}
            </button>
          </div>
        </aside>
      </div>

      <SettingsDialog open={settingsOpen} value={settings} serverKeys={serverKeys} onClose={() => setSettingsOpen(false)} onSave={saveSettings} />
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
