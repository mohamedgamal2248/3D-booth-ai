import { ELEVATION_SIDES, elevationSvg, elevationsDxf } from "./elevations";
import { proposalHtml } from "./proposal";
import JSZip from "jszip";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { OBJExporter } from "three/examples/jsm/exporters/OBJExporter.js";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import type { BoothInput, GenerationResult } from "../schema";
import { cutList, cutListDxf, floorPlanDxf, floorPlanSvg, printFiles } from "./drawings";
import { bomCsv, cutListCsv, elementsCsv, reportHtml } from "./report";
import { localeOf, tr, type Lang } from "../i18n";

export interface ExportContext {
  result: GenerationResult;
  input: BoothInput;
  booth: THREE.Group;
  logoDataUrl?: string | null;
  snapshots: { name: string; dataUrl: string }[];
}

function dataUrlToBytes(url: string) {
  const b64 = url.split(",")[1];
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** نسخة من البوث صالحة للتصدير (بدون إضاءات/خطوط) */
function exportableClone(booth: THREE.Group, scale = 1) {
  const clone = booth.clone(true);
  const toRemove: THREE.Object3D[] = [];
  clone.traverse((o) => {
    if ((o as THREE.Light).isLight || o instanceof THREE.Line || o.type === "Object3D") toRemove.push(o);
  });
  toRemove.forEach((o) => o.parent?.remove(o));
  clone.scale.setScalar(scale);
  clone.updateMatrixWorld(true);
  return clone;
}

export async function exportGlb(booth: THREE.Group): Promise<ArrayBuffer> {
  const exporter = new GLTFExporter();
  const res = await exporter.parseAsync(exportableClone(booth), { binary: true, onlyVisible: true });
  return res as ArrayBuffer;
}

export function exportObj(booth: THREE.Group): string {
  return new OBJExporter().parse(exportableClone(booth));
}

/** STL بالمليمتر — scale: 1 = مقاس حقيقي، 1/50 = ماكيت للطباعة ثلاثية الأبعاد */
export function exportStl(booth: THREE.Group, ratio: number): DataView {
  const obj = exportableClone(booth, 1000 * ratio);
  // STL: محور Z لأعلى
  obj.rotation.x = Math.PI / 2;
  obj.updateMatrixWorld(true);
  return new STLExporter().parse(obj, { binary: true }) as DataView;
}

export async function buildProjectZip(ctx: ExportContext, onProgress?: (m: string) => void, lang: Lang = "ar"): Promise<Blob> {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const { result, input, booth } = ctx;
  const { spec } = result;
  const zip = new JSZip();
  const slug = (input.companyName.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "booth").slice(0, 40);
  const root = zip.folder(`${slug}-booth`)!;

  onProgress?.(t("ملفات المشروع…", "Project files…"));
  root.file(
    "project/booth-project.json",
    JSON.stringify({ format: "3d-booth-ai/1", createdAt: new Date().toISOString(), input, result: { ...result } }, null, 2),
  );
  root.file("project/elements.csv", elementsCsv(spec, lang));

  onProgress?.(t("النماذج ثلاثية الأبعاد…", "3D models…"));
  root.file("3d/booth.glb", await exportGlb(booth));
  root.file("3d/booth.obj", exportObj(booth));
  root.file("3d/booth_full-scale_mm.stl", exportStl(booth, 1).buffer as ArrayBuffer);
  root.file("3d-print/booth_scale-1-50_mm.stl", exportStl(booth, 1 / 50).buffer as ArrayBuffer);

  onProgress?.(t("ملفات التصنيع…", "Fabrication files…"));
  const pieces = cutList(spec, lang);
  root.file("fabrication/floor-plan.dxf", floorPlanDxf(spec));
  root.file("fabrication/floor-plan.svg", floorPlanSvg(spec, lang));
  root.file("fabrication/cut-list.csv", cutListCsv(pieces, lang));
  root.file("fabrication/cut-list-panels.dxf", cutListDxf(pieces));
  root.file("fabrication/elevations.dxf", elevationsDxf(spec, lang));
  for (const side of ELEVATION_SIDES) root.file(`fabrication/elevation-${side}.svg`, elevationSvg(spec, side, { lang }));

  onProgress?.(t("ملفات الطباعة…", "Print files…"));
  const prints = printFiles(spec, { companyName: input.companyName, tagline: input.tagline, logoDataUrl: ctx.logoDataUrl });
  for (const p of prints) root.file(`print/${p.name}`, p.svg);
  if (ctx.logoDataUrl) root.file(`print/logo.${ctx.logoDataUrl.includes("image/svg") ? "svg" : "png"}`, dataUrlToBytes(ctx.logoDataUrl));

  onProgress?.(t("التقرير والصور…", "Report and images…"));
  for (const s of ctx.snapshots) root.file(`renders/${s.name}.png`, dataUrlToBytes(s.dataUrl));
  root.file("cost/bom.csv", bomCsv(spec, lang));
  root.file("cost/cost-summary.html", reportHtml(spec, input, result, ctx.snapshots, lang));
  root.file("proposal/proposal-ar.html", proposalHtml({ spec, input, result, images: ctx.snapshots, logo: ctx.logoDataUrl, lang: "ar" }));
  root.file("proposal/proposal-en.html", proposalHtml({ spec, input, result, images: ctx.snapshots, logo: ctx.logoDataUrl, lang: "en" }));

  const m = t("م", "m");
  const readmeAr = `# ${spec.title}

${spec.conceptSummary}

- المقاس: ${spec.footprint.width} × ${spec.footprint.depth} م — أقصى ارتفاع ${spec.footprint.maxHeight} م
- الإجمالي التقديري: ${spec.cost.total.toLocaleString(localeOf(lang))} ${spec.cost.currency}

## محتويات الحزمة

| المجلد | الملفات |
|---|---|
| \`project/\` | \`booth-project.json\` (يمكن استيراده في الموقع لاستكمال التعديل)، \`elements.csv\` (كل العناصر بالإحداثيات والمقاسات) |
| \`3d/\` | \`booth.glb\` (Blender / SketchUp / عارض ويب)، \`booth.obj\`، \`booth_full-scale_mm.stl\` |
| \`3d-print/\` | \`booth_scale-1-50_mm.stl\` ماكيت بمقياس 1:50 للطابعة ثلاثية الأبعاد |
| \`fabrication/\` | \`floor-plan.dxf\` (AutoCAD، بالمليمتر)، \`floor-plan.svg\`، \`elevations.dxf\` و \`elevation-*.svg\` (4 واجهات بالأبعاد)، \`cut-list.csv\` و \`cut-list-panels.dxf\` (ألواح 1220×2440) |
| \`print/\` | ملفات جرافيك SVG بالمقاس الحقيقي بالمليمتر + نزف 30 مم وعلامات قص |
| \`renders/\` | صور المناظير |
| \`proposal/\` | ملف عرض للعميل 6 صفحات A4 (عربي وإنجليزي)، افتحه في المتصفح واطبعه PDF |
| \`cost/\` | \`bom.csv\` قائمة المكونات والتكلفة، \`cost-summary.html\` تقرير قابل للطباعة PDF |

> نظام الإحداثيات: المتر، الأصل في منتصف الأرضية، +Z ناحية ممر الزوار.
> الأسعار تقديرية، وتتم مراجعة المقاسات مع مخطط المعرض الرسمي قبل التصنيع.
`;
  const readmeEn = `# ${spec.title}

${spec.conceptSummary}

- Size: ${spec.footprint.width} × ${spec.footprint.depth} ${m} — max height ${spec.footprint.maxHeight} ${m}
- Estimated total: ${spec.cost.total.toLocaleString(localeOf(lang))} ${spec.cost.currency}

## Package contents

| Folder | Files |
|---|---|
| \`project/\` | \`booth-project.json\` (import it back into the site to keep editing), \`elements.csv\` (all elements with positions and sizes) |
| \`3d/\` | \`booth.glb\` (Blender / SketchUp / web viewers), \`booth.obj\`, \`booth_full-scale_mm.stl\` |
| \`3d-print/\` | \`booth_scale-1-50_mm.stl\` 1:50 scale model for 3D printing |
| \`fabrication/\` | \`floor-plan.dxf\` (AutoCAD, millimeters), \`floor-plan.svg\`, \`elevations.dxf\` and \`elevation-*.svg\` (4 dimensioned elevations), \`cut-list.csv\` and \`cut-list-panels.dxf\` (1220×2440 sheets) |
| \`print/\` | Full-size SVG graphics in millimeters with 30 mm bleed and crop marks |
| \`renders/\` | Rendered views |
| \`proposal/\` | 6-page A4 client proposal (Arabic and English) — open in a browser and print to PDF |
| \`cost/\` | \`bom.csv\` bill of materials and costs, \`cost-summary.html\` printable report |

> Coordinates: meters, origin at the floor center, +Z toward the visitor aisle.
> Prices are estimates; verify dimensions against the organizer's official floor plan before fabrication.
`;
  root.file("README.md", lang === "en" ? readmeEn : readmeAr);

  onProgress?.(t("ضغط الملفات…", "Compressing…"));
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

export { downloadBlob } from "../download";

