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

export async function buildProjectZip(ctx: ExportContext, onProgress?: (m: string) => void): Promise<Blob> {
  const { result, input, booth } = ctx;
  const { spec } = result;
  const zip = new JSZip();
  const slug = (input.companyName.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "booth").slice(0, 40);
  const root = zip.folder(`${slug}-booth`)!;

  onProgress?.("ملفات المشروع…");
  root.file(
    "project/booth-project.json",
    JSON.stringify({ format: "3d-booth-ai/1", createdAt: new Date().toISOString(), input, result: { ...result } }, null, 2),
  );
  root.file("project/elements.csv", elementsCsv(spec));

  onProgress?.("النماذج ثلاثية الأبعاد…");
  root.file("3d/booth.glb", await exportGlb(booth));
  root.file("3d/booth.obj", exportObj(booth));
  root.file("3d/booth_full-scale_mm.stl", exportStl(booth, 1).buffer as ArrayBuffer);
  root.file("3d-print/booth_scale-1-50_mm.stl", exportStl(booth, 1 / 50).buffer as ArrayBuffer);

  onProgress?.("ملفات التصنيع…");
  const pieces = cutList(spec);
  root.file("fabrication/floor-plan.dxf", floorPlanDxf(spec));
  root.file("fabrication/floor-plan.svg", floorPlanSvg(spec));
  root.file("fabrication/cut-list.csv", cutListCsv(pieces));
  root.file("fabrication/cut-list-panels.dxf", cutListDxf(pieces));
  root.file("fabrication/elevations.dxf", elevationsDxf(spec));
  for (const side of ELEVATION_SIDES) root.file(`fabrication/elevation-${side}.svg`, elevationSvg(spec, side));

  onProgress?.("ملفات الطباعة…");
  const prints = printFiles(spec, { companyName: input.companyName, tagline: input.tagline, logoDataUrl: ctx.logoDataUrl });
  for (const p of prints) root.file(`print/${p.name}`, p.svg);
  if (ctx.logoDataUrl) root.file(`print/logo.${ctx.logoDataUrl.includes("image/svg") ? "svg" : "png"}`, dataUrlToBytes(ctx.logoDataUrl));

  onProgress?.("التقرير والصور…");
  for (const s of ctx.snapshots) root.file(`renders/${s.name}.png`, dataUrlToBytes(s.dataUrl));
  root.file("cost/bom.csv", bomCsv(spec));
  root.file("cost/cost-summary.html", reportHtml(spec, input, result, ctx.snapshots));
  root.file("proposal/proposal-ar.html", proposalHtml({ spec, input, result, images: ctx.snapshots, logo: ctx.logoDataUrl, lang: "ar" }));
  root.file("proposal/proposal-en.html", proposalHtml({ spec, input, result, images: ctx.snapshots, logo: ctx.logoDataUrl, lang: "en" }));

  root.file(
    "README.md",
    `# ${spec.title}

${spec.conceptSummary}

- المقاس: ${spec.footprint.width} × ${spec.footprint.depth} م — أقصى ارتفاع ${spec.footprint.maxHeight} م
- الإجمالي التقديري: ${spec.cost.total.toLocaleString()} ${spec.cost.currency}

## محتويات الحزمة

| المجلد | الملفات |
|---|---|
| \`project/\` | \`booth-project.json\` (يمكن استيراده في الموقع لاستكمال التعديل)، \`elements.csv\` (كل العناصر بالإحداثيات والمقاسات) |
| \`3d/\` | \`booth.glb\` (Blender / SketchUp / عارض ويب)، \`booth.obj\`، \`booth_full-scale_mm.stl\` |
| \`3d-print/\` | \`booth_scale-1-50_mm.stl\` ماكيت بمقياس 1:50 للطابعة ثلاثية الأبعاد |
| \`fabrication/\` | \`floor-plan.dxf\` (AutoCAD، بالمليمتر)، \`floor-plan.svg\`، \`elevations.dxf\` و \`elevation-*.svg\` (4 واجهات بالأبعاد)، \`cut-list.csv\` و \`cut-list-panels.dxf\` (ألواح 1220×2440) |
| \`print/\` | ملفات جرافيك SVG بالمقاس الحقيقي بالمليمتر + نزف ${30} مم وعلامات قص |
| \`renders/\` | صور المناظير |
| \`proposal/\` | ملف عرض للعميل 6 صفحات A4 (عربي وإنجليزي)، افتحه في المتصفح واطبعه PDF |
| \`cost/\` | \`bom.csv\` قائمة المكونات والتكلفة، \`cost-summary.html\` تقرير قابل للطباعة PDF |

> نظام الإحداثيات: المتر، الأصل في منتصف الأرضية، +Z ناحية ممر الزوار.
> الأسعار تقديرية، وتتم مراجعة المقاسات مع مخطط المعرض الرسمي قبل التصنيع.
`,
  );

  onProgress?.("ضغط الملفات…");
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

export { downloadBlob } from "../download";

