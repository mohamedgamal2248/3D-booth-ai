"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { BoothForm, type ProviderSettings } from "@/components/BoothForm";
import { CostSummary } from "@/components/CostSummary";
import type { BoothViewerHandle } from "@/components/BoothViewer";
import { generateRulesSpec } from "@/lib/generator";
import { BoothInputSchema, type BoothInput, type GenerationResult } from "@/lib/schema";
import type { BrandAssets } from "@/lib/three/textures";
import { buildProjectZip, downloadBlob, exportGlb, exportStl } from "@/lib/export/package";
import { floorPlanDxf, floorPlanSvg, printFiles } from "@/lib/export/drawings";
import { bomCsv, reportHtml } from "@/lib/export/report";

const BoothViewer = dynamic(() => import("@/components/BoothViewer").then((m) => m.BoothViewer), {
  ssr: false,
  loading: () => <div className="viewer loading">تحميل العارض ثلاثي الأبعاد…</div>,
});

const DEFAULT_INPUT: BoothInput = {
  companyName: "Nova Tech",
  tagline: "Smart solutions for a better future",
  industry: "تكنولوجيا",
  colors: { primary: "#0b5cff", secondary: "#14213d", accent: "#00c2a8" },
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

export default function Home() {
  const [input, setInput] = useState<BoothInput>(DEFAULT_INPUT);
  const [result, setResult] = useState<GenerationResult>(() => ({ spec: generateRulesSpec(DEFAULT_INPUT), source: "rules", warnings: [], research: [] }));
  const [resultInput, setResultInput] = useState<BoothInput>(DEFAULT_INPUT);
  const [logo, setLogo] = useState<string | null>(null);
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);
  const [provider, setProvider] = useState<ProviderSettings>({ provider: "auto", apiKey: "", model: "", baseUrl: "" });
  const [serverKeys, setServerKeys] = useState({ claude: false, meta: false });
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [tab, setTab] = useState<"cost" | "elements" | "files">("cost");
  const viewer = useRef<BoothViewerHandle>(null);

  useEffect(() => {
    fetch("/api/generate")
      .then((r) => r.json())
      .then(setServerKeys)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!logo) return setLogoImg(null);
    const img = new Image();
    img.onload = () => setLogoImg(img);
    img.src = logo;
  }, [logo]);

  const brand: BrandAssets = useMemo(
    () => ({ companyName: resultInput.companyName, tagline: resultInput.tagline, logo: logoImg }),
    [resultInput.companyName, resultInput.tagline, logoImg],
  );

  async function generate() {
    const parsed = BoothInputSchema.safeParse(input);
    if (!parsed.success) {
      setError("راجع البيانات: " + parsed.error.issues.map((i) => i.path.join(".")).join("، "));
      return;
    }
    setBusy(true);
    setError(null);
    setLog([]);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: parsed.data, provider }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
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
          if (ev.type === "status") setLog((l) => [...l, ev.message]);
          else if (ev.type === "result") {
            setResult(ev.result);
            setResultInput(parsed.data);
          } else if (ev.type === "error") throw new Error(ev.message);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function importProject(file: File) {
    file
      .text()
      .then((t) => {
        const j = JSON.parse(t);
        const inp = BoothInputSchema.parse(j.input);
        if (!j.result?.spec?.elements) throw new Error("ملف غير صالح");
        setInput(inp);
        setResultInput(inp);
        setResult({ warnings: [], research: [], source: "rules", ...j.result });
        setError(null);
      })
      .catch((e) => setError("تعذّر استيراد المشروع: " + (e instanceof Error ? e.message : e)));
  }

  const snapshots = () => {
    const v = viewer.current!;
    return (["iso", "iso2", "front", "top"] as const).map((name) => ({ name: `view-${name}`, dataUrl: v.snapshot(name) }));
  };

  async function run(label: string, fn: () => Promise<void> | void) {
    setExporting(label);
    try {
      await new Promise((r) => setTimeout(r, 30));
      await fn();
    } catch (e) {
      setError(`فشل التصدير: ${e instanceof Error ? e.message : e}`);
    } finally {
      setExporting(null);
    }
  }

  const slug = (resultInput.companyName.replace(/[^\p{L}\p{N}]+/gu, "-") || "booth").slice(0, 40);
  const spec = result.spec;

  const downloads: { label: string; desc: string; act: () => Promise<void> | void }[] = [
    {
      label: "📦 حزمة المشروع الكاملة (ZIP)",
      desc: "كل الملفات: 3D + تصنيع + طباعة + تكلفة + صور",
      act: async () => {
        const booth = viewer.current?.getBooth();
        if (!booth) throw new Error("العارض غير جاهز");
        const blob = await buildProjectZip({ result, input: resultInput, booth, logoDataUrl: logo, snapshots: snapshots() }, (m) => setExporting(m));
        downloadBlob(blob, `${slug}-booth-project.zip`);
      },
    },
    {
      label: "🧊 نموذج GLB",
      desc: "Blender / SketchUp / عارض ويب",
      act: async () => downloadBlob(new Blob([await exportGlb(viewer.current!.getBooth()!)], { type: "model/gltf-binary" }), `${slug}-booth.glb`),
    },
    {
      label: "🖨️ STL ماكيت 1:50",
      desc: "للطابعة ثلاثية الأبعاد (مم)",
      act: () => downloadBlob(new Blob([exportStl(viewer.current!.getBooth()!, 1 / 50).buffer as ArrayBuffer], { type: "model/stl" }), `${slug}-booth-1-50.stl`),
    },
    { label: "📐 مخطط أرضي DXF", desc: "AutoCAD بالمليمتر", act: () => downloadBlob(new Blob([floorPlanDxf(spec)], { type: "application/dxf" }), `${slug}-floor-plan.dxf`) },
    { label: "🗺️ مخطط أرضي SVG", desc: "للعرض والطباعة", act: () => downloadBlob(new Blob([floorPlanSvg(spec)], { type: "image/svg+xml" }), `${slug}-floor-plan.svg`) },
    { label: "📊 قائمة التكلفة CSV", desc: "تفتح في Excel", act: () => downloadBlob(new Blob([bomCsv(spec)], { type: "text/csv" }), `${slug}-bom.csv`) },
    {
      label: "📄 تقرير التكلفة",
      desc: "HTML قابل للطباعة PDF",
      act: () => downloadBlob(new Blob([reportHtml(spec, resultInput, result, snapshots().slice(0, 2))], { type: "text/html" }), `${slug}-cost-summary.html`),
    },
    { label: "🖼️ صورة المنظور PNG", desc: "1600×1000", act: () => fetch(viewer.current!.snapshot()).then((r) => r.blob()).then((b) => downloadBlob(b, `${slug}-render.png`)) },
  ];

  const prints = useMemo(() => printFiles(spec, { companyName: resultInput.companyName, tagline: resultInput.tagline, logoDataUrl: logo }), [spec, resultInput, logo]);

  return (
    <main className="app" dir="rtl">
      <header className="topbar">
        <div className="brand">
          <span className="logo-dot" />
          <b>Booth AI</b>
          <span className="muted">مصمم بوثات المعارض ثلاثي الأبعاد بالذكاء الاصطناعي</span>
        </div>
      </header>
      <div className="layout">
        <aside className="sidebar">
          <BoothForm
            value={input}
            onChange={setInput}
            logo={logo}
            onLogo={setLogo}
            provider={provider}
            onProvider={setProvider}
            serverKeys={serverKeys}
            busy={busy}
            onSubmit={generate}
            onImport={importProject}
          />
        </aside>
        <section className="content">
          <div className="hero-row">
            <div>
              <h2>{spec.title}</h2>
              <div className="muted small">
                {spec.footprint.width}×{spec.footprint.depth} م — أقصى ارتفاع {spec.footprint.maxHeight} م — {spec.elements.length} عنصر —{" "}
                {result.source === "ai" ? (
                  <span className="badge ok">AI: {result.model}</span>
                ) : (
                  <span className="badge">محرك القواعد المحلي</span>
                )}
              </div>
            </div>
          </div>
          {(busy || log.length > 0) && (
            <div className={`log ${busy ? "active" : ""}`}>
              {log.slice(-6).map((l, i) => (
                <div key={i}>• {l}</div>
              ))}
              {busy && <div className="spinner" />}
            </div>
          )}
          {error && <div className="error">{error}</div>}
          {result.warnings.length > 0 && (
            <details className="warnings">
              <summary>تنبيهات المقاسات ({result.warnings.length})</summary>
              <ul>
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </details>
          )}
          <BoothViewer ref={viewer} spec={spec} brand={brand} />
          <p className="concept">{spec.conceptSummary}</p>

          <div className="tabs">
            {(
              [
                ["cost", "💰 التكلفة التقديرية"],
                ["elements", "🧩 المكونات والمقاسات"],
                ["files", "⬇️ تحميل الملفات"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
                {l}
              </button>
            ))}
          </div>

          {tab === "cost" && <CostSummary spec={spec} budget={resultInput.budget} />}

          {tab === "elements" && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>العنصر</th>
                    <th>المقاس (ع×ع×ا) م</th>
                    <th>الموضع (x, z, y)</th>
                    <th>الدوران</th>
                    <th>الخامة</th>
                    <th>اللون</th>
                    <th>ملاحظات</th>
                  </tr>
                </thead>
                <tbody>
                  {spec.elements.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <b>{e.label}</b>
                        <div className="muted small">{e.type}</div>
                      </td>
                      <td>
                        {e.width} × {e.depth} × {e.height}
                      </td>
                      <td>
                        {e.x}, {e.z}, {e.y}
                      </td>
                      <td>{e.rotationY}°</td>
                      <td>{e.material}</td>
                      <td>
                        <span className="swatch" style={{ background: e.color }} /> {e.color}
                      </td>
                      <td className="small">{e.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h4>ملاحظات التصنيع</h4>
              <ul>
                {spec.fabricationNotes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
              <div className="muted">المدة التقديرية للتنفيذ: {spec.timelineDays} يوم</div>
              {result.research.length > 0 && (
                <>
                  <h4>مصادر البحث عن الأسعار</h4>
                  <ul className="small">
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

          {tab === "files" && (
            <div>
              <div className="downloads">
                {downloads.map((d) => (
                  <button key={d.label} className="dl" disabled={!!exporting} onClick={() => run(d.label, d.act)}>
                    <b>{d.label}</b>
                    <span className="muted small">{d.desc}</span>
                  </button>
                ))}
              </div>
              {exporting && <div className="log active">⏳ {exporting}</div>}
              <h4>ملفات الطباعة (بالمقاس الحقيقي + نزف 30 مم)</h4>
              <div className="prints">
                {prints.map((p) => (
                  <div key={p.name} className="print-card">
                    <div className="print-thumb" dangerouslySetInnerHTML={{ __html: p.svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, 'width="100%"') }} />
                    <div>
                      <b>{p.label}</b>
                      <div className="muted small">
                        {p.widthMm} × {p.heightMm} مم
                      </div>
                      <button className="link" onClick={() => downloadBlob(new Blob([p.svg], { type: "image/svg+xml" }), p.name)}>
                        تحميل SVG
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
