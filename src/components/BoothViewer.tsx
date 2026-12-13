"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import * as THREE from "three";
import { clampCenter } from "@/lib/extents";
import { tr } from "@/lib/i18n";
import { useLang } from "./LangProvider";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { BoothSpec } from "@/lib/schema";
import { buildBooth } from "@/lib/three/buildBooth";
import type { BrandAssets } from "@/lib/three/textures";
import { Icon } from "./Icon";

export type ViewName = "iso" | "iso2" | "front" | "top" | "left" | "right";

export interface BoothViewerHandle {
  getBooth(): THREE.Group | null;
  /** clean: من غير الأبعاد والإنسان والشبكة وبإضاءة نهارية (للصور الواقعية بالـ AI) */
  snapshot(view?: ViewName, width?: number, height?: number, opts?: { clean?: boolean; format?: "png" | "jpeg" }): string;
  /** فيديو جولة حوالين البوث وجواه (WebM) */
  recordTour(onProgress?: (p: number) => void, seconds?: number): Promise<Blob>;
}

interface Props {
  spec: BoothSpec;
  brand: BrandAssets;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** نهاية سحب عنصر بالماوس */
  onMove?: (id: string, x: number, z: number) => void;
  busy?: boolean;
  busyText?: string;
}

const DAY = { bg: "#f2f2f2", floor: "#e6e6e6", grid1: "#d0d0d0", grid2: "#dcdcdc" };
const NIGHT = { bg: "#0d0d0d", floor: "#1a1a1a", grid1: "#2c2c2c", grid2: "#222222" };

function labelSprite(text: string, k = 1, dark = false) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = dark ? "#ffffff" : "#0a0a0a";
  ctx.beginPath();
  ctx.roundRect(8, 10, 240, 44, 22);
  ctx.fill();
  ctx.fillStyle = dark ? "#0a0a0a" : "#ffffff";
  ctx.font = "600 26px 'IBM Plex Sans Arabic', Tahoma, Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.scale.set(0.9 * k, 0.225 * k, 1);
  s.renderOrder = 10;
  return s;
}

function dimensionLine(a: THREE.Vector3, b: THREE.Vector3, text: string, k = 1, dark = false) {
  const g = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: dark ? "#ffffff" : "#0a0a0a", depthTest: false, transparent: true, opacity: 0.75 });
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), mat);
  line.renderOrder = 9;
  g.add(line);
  const dir = b.clone().sub(a).normalize();
  const perp = new THREE.Vector3(-dir.z, 0, dir.x);
  if (perp.lengthSq() < 0.01) perp.set(1, 0, 0);
  for (const p of [a, b]) {
    const t = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p.clone().addScaledVector(perp, 0.12), p.clone().addScaledVector(perp, -0.12)]), mat);
    t.renderOrder = 9;
    g.add(t);
  }
  const s = labelSprite(text, k, dark);
  s.position.copy(a.clone().add(b).multiplyScalar(0.5)).add(new THREE.Vector3(0, 0.18 * k, 0));
  g.add(s);
  return g;
}

function humanFigure() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: "#9a9a9a", roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.85, 6, 16), m);
  body.position.y = 1.0;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), m);
  head.position.y = 1.63;
  for (const x of [-0.09, 0.09]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.6, 4, 8), m);
    leg.position.set(x, 0.38, 0);
    g.add(leg);
  }
  g.add(body, head);
  g.traverse((o) => (o.castShadow = true));
  g.name = "human-scale";
  return g;
}

const VIEWS: [ViewName, string, string][] = [
  ["iso", "منظور", "3D"],
  ["front", "أمامي", "Front"],
  ["top", "علوي", "Top"],
  ["left", "يسار", "Left"],
  ["right", "يمين", "Right"],
];

export const BoothViewer = forwardRef<BoothViewerHandle, Props>(function BoothViewer({ spec, brand, selectedId, onSelect, onMove, busy, busyText }, ref) {
  const { t, lang } = useLang();
  const mountRef = useRef<HTMLDivElement>(null);
  const ctx = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    booth: THREE.Group | null;
    helpers: THREE.Group;
    human: THREE.Group;
    selection: THREE.Box3Helper;
    hall: THREE.Mesh;
    grid: THREE.GridHelper;
  } | null>(null);
  const footprintKey = useRef("");
  const specRef = useRef(spec);
  specRef.current = spec;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const walkRef = useRef(false);
  const recordingRef = useRef(false);
  const walkStep = useRef<((f: number, s: number, dt: number) => void) | null>(null);
  const walkPad = useRef({ f: 0, s: 0 });
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const [walk, setWalk] = useState(false);
  const [showDims, setShowDims] = useState(true);
  const [showHuman, setShowHuman] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [night, setNight] = useState(false);
  const [view, setViewState] = useState<ViewName>("iso");

  const fit = (v: ViewName, cam: THREE.PerspectiveCamera, controls: OrbitControls) => {
    const { width: W, depth: D, maxHeight: H } = specRef.current.footprint;
    const r = Math.max(W, D, H) * 1.35 + 2;
    const target = new THREE.Vector3(0, Math.min(H, 3) * 0.45, 0);
    const pos: Record<ViewName, THREE.Vector3> = {
      iso: new THREE.Vector3(r * 0.75, r * 0.55, r * 0.95),
      iso2: new THREE.Vector3(-r * 0.75, r * 0.45, r * 0.95),
      front: new THREE.Vector3(0, H * 0.5 + 0.4, r * 1.15),
      top: new THREE.Vector3(0, r * 1.6, 0.01),
      left: new THREE.Vector3(-r * 1.15, H * 0.5 + 0.4, 0),
      right: new THREE.Vector3(r * 1.15, H * 0.5 + 0.4, 0),
    };
    cam.position.copy(pos[v]);
    controls.target.copy(target);
    controls.update();
  };

  // تهيئة المشهد مرة واحدة
  useEffect(() => {
    const mount = mountRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(DAY.bg);
    scene.fog = new THREE.Fog(DAY.bg, 35, 80);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const camera = new THREE.PerspectiveCamera(40, mount.clientWidth / mount.clientHeight, 0.05, 300);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.minDistance = 1.5;
    controls.maxDistance = 60;

    const hall = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: DAY.floor, roughness: 0.92 }));
    hall.rotation.x = -Math.PI / 2;
    hall.position.y = -0.001;
    hall.receiveShadow = true;
    scene.add(hall);
    const grid = new THREE.GridHelper(60, 60, DAY.grid1, DAY.grid2);
    grid.position.y = 0.0005;
    scene.add(grid);

    const hemi = new THREE.HemisphereLight("#ffffff", "#a0a0a0", 1.1);
    hemi.name = "hemi";
    scene.add(hemi);
    const sun = new THREE.DirectionalLight("#ffffff", 1.8);
    sun.name = "sun";
    sun.position.set(8, 14, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);

    const helpers = new THREE.Group();
    scene.add(helpers);
    const human = humanFigure();
    scene.add(human);
    const selection = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color("#0a0a0a"));
    selection.visible = false;
    (selection.material as THREE.LineBasicMaterial).depthTest = false;
    selection.renderOrder = 20;
    scene.add(selection);

    ctx.current = { renderer, scene, camera, controls, booth: null, helpers, human, selection, hall, grid };

    // اختيار عنصر بالضغط، وسحب العنصر المحدد على الأرضية، والتلفت في وضع الجولة
    const ray = new THREE.Raycaster();
    const ndc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    };
    const pick = (e: PointerEvent): THREE.Object3D | null => {
      const c = ctx.current;
      if (!c?.booth) return null;
      ray.setFromCamera(ndc(e), camera);
      for (const h of ray.intersectObject(c.booth, true)) {
        let o: THREE.Object3D | null = h.object;
        while (o && !o.userData.elementId) o = o.parent;
        if (o && o.userData.type !== "platform") return o;
      }
      return null;
    };
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPlane = (e: PointerEvent) => {
      ray.setFromCamera(ndc(e), camera);
      return ray.ray.intersectPlane(plane, new THREE.Vector3());
    };
    let down: { x: number; y: number; obj: THREE.Object3D | null; offset: THREE.Vector3 | null; start: THREE.Vector3 } | null = null;
    let dragging = false;
    let look: { x: number; y: number; yaw: number; pitch: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (recordingRef.current) return; // تجاهل أي تحكم أثناء تسجيل الفيديو
      if (walkRef.current) {
        const dir = camera.getWorldDirection(new THREE.Vector3());
        look = { x: e.clientX, y: e.clientY, yaw: Math.atan2(dir.x, dir.z), pitch: Math.asin(dir.y) };
        renderer.domElement.setPointerCapture(e.pointerId);
        return;
      }
      const obj = pick(e);
      const p = obj ? hitPlane(e) : null;
      down = { x: e.clientX, y: e.clientY, obj, offset: obj && p ? obj.position.clone().sub(p) : null, start: obj ? obj.position.clone() : new THREE.Vector3() };
      // السحب بيبدأ بس لو العنصر متحدد بالفعل (عشان الدوران يفضل سهل)
      if (obj && obj.userData.elementId === selectedRef.current && onMoveRef.current) {
        controls.enabled = false;
        renderer.domElement.setPointerCapture(e.pointerId);
      }
    };
    const onMovePtr = (e: PointerEvent) => {
      if (look) {
        const yaw = look.yaw - (e.clientX - look.x) * 0.004;
        const pitch = Math.max(-0.9, Math.min(0.9, look.pitch - (e.clientY - look.y) * 0.004));
        const t = camera.position.clone().add(new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)));
        camera.lookAt(t);
        controls.target.copy(t);
        return;
      }
      if (!down?.obj || controls.enabled || !down.offset) return;
      if (!dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) return;
      dragging = true;
      const p = hitPlane(e);
      if (!p) return;
      const { width: W, depth: D } = specRef.current.footprint;
      const snap = (v: number) => Math.round(v / 0.05) * 0.05;
      const n = p.add(down.offset);
      const el = specRef.current.elements.find((x) => x.id === down!.obj!.userData.elementId);
      if (el) {
        // نحسب المركز الجديد للعنصر ونخليه كله جوه البوث (مش مركزه بس)
        const ox = down.start.x - el.x;
        const oz = down.start.z - el.z;
        const cc = clampCenter(el, snap(n.x) - ox, snap(n.z) - oz, W, D);
        down.obj.position.x = cc.x + ox;
        down.obj.position.z = cc.z + oz;
      }
      const c = ctx.current;
      if (c) c.selection.box.setFromObject(down.obj).expandByScalar(0.03);
      renderer.domElement.style.cursor = "grabbing";
    };
    const onUp = (e: PointerEvent) => {
      if (look) {
        look = null;
        return;
      }
      const d = down;
      down = null;
      const wasDrag = dragging;
      dragging = false;
      controls.enabled = true;
      renderer.domElement.style.cursor = "";
      if (!d) return;
      if (wasDrag && d.obj) {
        const id = d.obj.userData.elementId as string;
        const el = specRef.current.elements.find((x) => x.id === id);
        if (el) onMoveRef.current?.(id, Math.round((el.x + d.obj.position.x - d.start.x) * 100) / 100, Math.round((el.z + d.obj.position.z - d.start.z) * 100) / 100);
        return;
      }
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
      onSelectRef.current(d.obj ? d.obj.userData.elementId : null);
    };
    const onHover = (e: PointerEvent) => {
      if (down || look || walkRef.current || e.pointerType !== "mouse") return;
      const obj = pick(e);
      renderer.domElement.style.cursor = obj ? (obj.userData.elementId === selectedRef.current ? "grab" : "pointer") : "";
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointermove", onMovePtr);
    renderer.domElement.addEventListener("pointermove", onHover);
    renderer.domElement.addEventListener("pointerup", onUp);

    // حركة الجولة بالكيبورد
    const keys = new Set<string>();
    const kd = (e: KeyboardEvent) => {
      if (!walkRef.current || recordingRef.current || (e.target as HTMLElement).closest?.("input, textarea, select")) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        keys.add(k);
        e.preventDefault();
      }
    };
    const ku = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    walkStep.current = (fwd: number, side: number, dt: number) => {
      const dir = camera.getWorldDirection(new THREE.Vector3());
      dir.y = 0;
      dir.normalize();
      const right = new THREE.Vector3(-dir.z, 0, dir.x);
      const mv = dir.multiplyScalar(fwd).add(right.multiplyScalar(side)).multiplyScalar(1.6 * dt);
      const { width: W, depth: D } = specRef.current.footprint;
      const np = camera.position.clone().add(mv);
      np.x = Math.max(-W / 2 - 4, Math.min(W / 2 + 4, np.x));
      np.z = Math.max(-D / 2 - 4, Math.min(D / 2 + 5, np.z));
      const delta = np.sub(camera.position);
      camera.position.add(delta);
      controls.target.add(delta);
    };
    let last = performance.now();

    let raf = 0;
    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (walkRef.current) {
        const f = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0) + walkPad.current.f;
        const sd = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0) + walkPad.current.s;
        if (f || sd) walkStep.current?.(f, sd, dt);
      } else controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth,
        h = mount.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    ro.observe(mount);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointermove", onMovePtr);
      renderer.domElement.removeEventListener("pointermove", onHover);
      renderer.domElement.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      controls.dispose();
      pmrem.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      ctx.current = null;
    };
  }, []);

  // إعادة بناء البوث عند تغيير المواصفات (الكاميرا تفضل مكانها إلا لو المقاس اتغير)
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    if (c.booth) {
      c.scene.remove(c.booth);
      c.booth.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
    }
    const booth = buildBooth(spec, { brand });
    c.scene.add(booth);
    c.booth = booth;

    c.helpers.clear();
    const { width: W, depth: D, maxHeight: H } = spec.footprint;
    const off = 0.5;
    const k = Math.min(3, Math.max(0.9, Math.max(W, D) / 5));
    c.helpers.add(dimensionLine(new THREE.Vector3(-W / 2, 0.02, D / 2 + off), new THREE.Vector3(W / 2, 0.02, D / 2 + off), `${W} ${tr(lang, "م", "m")}`, k, night));
    c.helpers.add(dimensionLine(new THREE.Vector3(W / 2 + off, 0.02, -D / 2), new THREE.Vector3(W / 2 + off, 0.02, D / 2), `${D} ${tr(lang, "م", "m")}`, k, night));
    const tallest = spec.elements.reduce((m, e) => Math.max(m, e.y + e.height), 0);
    c.helpers.add(dimensionLine(new THREE.Vector3(-W / 2 - off, 0, -D / 2), new THREE.Vector3(-W / 2 - off, tallest, -D / 2), `${Math.round(tallest * 100) / 100} ${tr(lang, "م", "m")}`, k, night));
    const limit = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, D)), new THREE.LineDashedMaterial({ color: night ? "#ffffff" : "#0a0a0a", dashSize: 0.2, gapSize: 0.14, transparent: true, opacity: 0.25 }));
    limit.computeLineDistances();
    limit.position.y = H / 2;
    c.helpers.add(limit);
    const aisle = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(W + 6, 12), 3), new THREE.MeshStandardMaterial({ color: night ? "#262626" : "#d9d9d9", roughness: 1 }));
    aisle.rotation.x = -Math.PI / 2;
    aisle.position.set(0, 0.0008, D / 2 + 1.6);
    aisle.receiveShadow = true;
    c.helpers.add(aisle);
    const aisleLbl = labelSprite(tr(lang, "ممر الزوار", "Visitor aisle"), k, night);
    aisleLbl.position.set(0, 0.25, D / 2 + 2.6);
    c.helpers.add(aisleLbl);
    c.human.position.set(W / 2 + 0.9, 0, D / 2 + 0.9);

    const key = `${W}|${D}|${H}`;
    if (footprintKey.current !== key) {
      footprintKey.current = key;
      fit("iso", c.camera, c.controls);
      setViewState("iso");
    }
  }, [spec, brand, night, lang]);

  // إطار التحديد
  useEffect(() => {
    const c = ctx.current;
    if (!c?.booth) return;
    const g = selectedId ? c.booth.children.find((o) => o.userData.elementId === selectedId) : null;
    if (g) {
      c.selection.box.setFromObject(g).expandByScalar(0.03);
      c.selection.visible = true;
    } else c.selection.visible = false;
  }, [selectedId, spec]);

  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    const pal = night ? NIGHT : DAY;
    c.helpers.visible = showDims;
    c.human.visible = showHuman;
    c.controls.autoRotate = autoRotate;
    c.controls.autoRotateSpeed = 0.8;
    (c.scene.getObjectByName("hemi") as THREE.HemisphereLight).intensity = night ? 0.25 : 1.1;
    (c.scene.getObjectByName("sun") as THREE.DirectionalLight).intensity = night ? 0.2 : 1.8;
    c.scene.background = new THREE.Color(pal.bg);
    (c.scene.fog as THREE.Fog).color.set(pal.bg);
    (c.hall.material as THREE.MeshStandardMaterial).color.set(pal.floor);
    c.renderer.toneMappingExposure = night ? 1.3 : 1.0;
    (c.selection.material as THREE.LineBasicMaterial).color.set(night ? "#ffffff" : "#0a0a0a");
  }, [showDims, showHuman, autoRotate, night]);

  useImperativeHandle(ref, () => ({
    getBooth: () => ctx.current?.booth ?? null,
    snapshot(v?: ViewName, width = 1600, height = 1000, opts = {}) {
      const c = ctx.current!;
      const prev = { pos: c.camera.position.clone(), target: c.controls.target.clone(), aspect: c.camera.aspect, sel: c.selection.visible };
      const hemi = c.scene.getObjectByName("hemi") as THREE.HemisphereLight;
      const sun = c.scene.getObjectByName("sun") as THREE.DirectionalLight;
      const hallMat = c.hall.material as THREE.MeshStandardMaterial;
      const look = {
        helpers: c.helpers.visible,
        human: c.human.visible,
        grid: c.grid.visible,
        bg: c.scene.background,
        fog: (c.scene.fog as THREE.Fog).color.clone(),
        hall: hallMat.color.clone(),
        hemi: hemi.intensity,
        sun: sun.intensity,
        exposure: c.renderer.toneMappingExposure,
      };
      if (opts.clean) {
        c.helpers.visible = false;
        c.human.visible = false;
        c.grid.visible = false;
        c.scene.background = new THREE.Color(DAY.bg);
        (c.scene.fog as THREE.Fog).color.set(DAY.bg);
        hallMat.color.set(DAY.floor);
        hemi.intensity = 1.1;
        sun.intensity = 1.8;
        c.renderer.toneMappingExposure = 1.0;
      }
      const size = c.renderer.getSize(new THREE.Vector2());
      const pr = c.renderer.getPixelRatio();
      c.selection.visible = false;
      c.renderer.setPixelRatio(1);
      c.renderer.setSize(width, height, false);
      c.camera.aspect = width / height;
      c.camera.updateProjectionMatrix();
      if (v) fit(v, c.camera, c.controls);
      c.renderer.render(c.scene, c.camera);
      const url = opts.format === "jpeg" ? c.renderer.domElement.toDataURL("image/jpeg", 0.9) : c.renderer.domElement.toDataURL("image/png");
      if (opts.clean) {
        c.helpers.visible = look.helpers;
        c.human.visible = look.human;
        c.grid.visible = look.grid;
        c.scene.background = look.bg;
        (c.scene.fog as THREE.Fog).color.copy(look.fog);
        hallMat.color.copy(look.hall);
        hemi.intensity = look.hemi;
        sun.intensity = look.sun;
        c.renderer.toneMappingExposure = look.exposure;
      }
      c.renderer.setPixelRatio(pr);
      c.renderer.setSize(size.x, size.y);
      c.camera.aspect = prev.aspect;
      c.camera.updateProjectionMatrix();
      c.camera.position.copy(prev.pos);
      c.controls.target.copy(prev.target);
      c.controls.update();
      c.selection.visible = prev.sel;
      return url;
    },
    async recordTour(onProgress, seconds = 14) {
      const c = ctx.current;
      if (!c) throw new Error(tr(lang, "العارض مش جاهز", "The viewer isn’t ready"));
      if (recordingRef.current) throw new Error(tr(lang, "فيه تسجيل شغال بالفعل", "A recording is already running"));
      const canvas = c.renderer.domElement;
      if (typeof MediaRecorder === "undefined" || !canvas.captureStream) throw new Error(tr(lang, "المتصفح ده مش بيدعم تسجيل الفيديو", "This browser can’t record video"));
      const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error(tr(lang, "المتصفح ده مش بيدعم تسجيل الفيديو", "This browser can’t record video"));
      const prev = { pos: c.camera.position.clone(), target: c.controls.target.clone(), sel: c.selection.visible, walk: walkRef.current };
      walkRef.current = true; // نوقف OrbitControls أثناء التسجيل
      recordingRef.current = true;
      c.selection.visible = false;
      const stream = canvas.captureStream(30);
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      const done = new Promise<Blob>((ok) => (rec.onstop = () => ok(new Blob(chunks, { type: mime.split(";")[0] }))));
      const { width: W, depth: D, maxHeight: H } = specRef.current.footprint;
      const R = Math.max(W, D) * 0.75 + 3;
      const center = new THREE.Vector3(0, Math.min(H, 3) * 0.45, 0);
      const ease = (t: number) => t * t * (3 - 2 * t);
      rec.start(250);
      const t0 = performance.now();
      await new Promise<void>((resolve) => {
        const step = () => {
          // لو العارض اتقفل في النص نوقف بدل ما نكمّل على مشهد اتمسح
          if (ctx.current !== c) return resolve();
          const t = Math.min(1, (performance.now() - t0) / (seconds * 1000));
          if (t < 0.72) {
            // لفة كاملة حوالين البوث وهي بتنزل لمستوى العين
            const k = t / 0.72;
            const a = Math.PI * 0.5 - k * Math.PI * 2;
            c.camera.position.set(Math.cos(a) * R, 1.7 + (1 - ease(k)) * (H * 0.9), Math.sin(a) * R);
            c.camera.lookAt(center);
          } else {
            // دخول من الممر لجوه البوث
            const k = ease((t - 0.72) / 0.28);
            c.camera.position.set(0, 1.65, R - k * (R - D * 0.15));
            c.camera.lookAt(new THREE.Vector3(0, 1.5 - k * 0.1, -D / 2));
          }
          onProgress?.(t);
          if (t < 1) requestAnimationFrame(step);
          else resolve();
        };
        step();
      });
      rec.stop();
      stream.getTracks().forEach((tr) => tr.stop());
      recordingRef.current = false;
      if (ctx.current !== c) throw new Error(tr(lang, "اتقفل العارض أثناء التسجيل", "The viewer closed during recording"));
      walkRef.current = prev.walk;
      c.camera.position.copy(prev.pos);
      c.controls.target.copy(prev.target);
      c.camera.lookAt(prev.target);
      c.selection.visible = prev.sel;
      return done;
    },

  }));

  const toggleWalk = () => {
    const c = ctx.current;
    if (!c) return;
    const next = !walkRef.current;
    walkRef.current = next;
    setWalk(next);
    document.body.dataset.walk = next ? "1" : "";
    if (next) {
      onSelectRef.current(null);
      setAutoRotate(false);
      const { depth: D } = specRef.current.footprint;
      // نبدأ من الممر على مستوى العين
      c.camera.position.set(0, 1.6, D / 2 + 2.2);
      c.controls.target.set(0, 1.5, 0);
      c.camera.lookAt(c.controls.target);
    } else {
      fit("iso", c.camera, c.controls);
      setViewState("iso");
    }
  };
  useEffect(
    () => () => {
      document.body.dataset.walk = "";
    },
    [],
  );

  const setView = (v: ViewName) => {
    if (walkRef.current) {
      walkRef.current = false;
      setWalk(false);
      document.body.dataset.walk = "";
    }

    const c = ctx.current;
    if (c) fit(v, c.camera, c.controls);
    setViewState(v);
  };

  return (
    <div className={`viewer ${night ? "is-night" : ""}`}>
      <div ref={mountRef} className="viewer-canvas" />
      <div className="vt vt-top">
        <div className="seg">
          {VIEWS.map(([v, ar, en]) => (
            <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)}>
              {t(ar, en)}
            </button>
          ))}
        </div>
      </div>
      <div className="vt vt-bottom">
        <button className={`tog ${showDims ? "on" : ""}`} onClick={() => setShowDims(!showDims)} title={t("الأبعاد", "Dimensions")}>
          <Icon name="ruler" /> {t("الأبعاد", "Dimensions")}
        </button>
        <button className={`tog ${showHuman ? "on" : ""}`} onClick={() => setShowHuman(!showHuman)} title={t("مقياس إنسان", "Human scale")}>
          <Icon name="person" /> {t("المقياس", "Scale")}
        </button>
        <button className={`tog ${autoRotate ? "on" : ""}`} onClick={() => setAutoRotate(!autoRotate)} title={t("دوران", "Auto-rotate")}>
          <Icon name="rotate" /> {t("دوران", "Rotate")}
        </button>
        <button className={`tog ${night ? "on" : ""}`} onClick={() => setNight(!night)} title={t("إضاءة مسائية", "Evening lighting")}>
          <Icon name="moon" /> {t("مسائي", "Night")}
        </button>
        <button className={`tog ${walk ? "on" : ""}`} onClick={toggleWalk} title={t("جولة بعين الزائر (W A S D)", "Walk through as a visitor (W A S D)")}>
          <Icon name="walk" /> {t("جولة", "Walk")}
        </button>
      </div>
      {walk ? (
        <>
          <div className="walk-pad" dir="ltr" aria-label={t("تحكم الجولة", "Walk controls")}>
            {(
              [
                ["↑", 1, 0, t("قدام", "Forward")],
                ["←", 0, -1, t("شمال", "Left")],
                ["↓", -1, 0, t("ورا", "Back")],
                ["→", 0, 1, t("يمين", "Right")],
              ] as [string, number, number, string][]
            ).map(([l, f, sd, name]) => (
              <button
                key={l}
                onPointerDown={() => (walkPad.current = { f, s: sd })}
                onPointerUp={() => (walkPad.current = { f: 0, s: 0 })}
                onPointerLeave={() => (walkPad.current = { f: 0, s: 0 })}
                aria-label={name}
              >
                {l}
              </button>
            ))}
          </div>
          <div className="vt-hint walk-hint">{t("W A S D أو الأسهم للمشي · اسحب للتلفت", "W A S D or arrows to walk · drag to look around")}</div>
        </>
      ) : (
        <div className="vt-hint">{t("اضغط على عنصر لتحديده ثم اسحبه لتحريكه · اسحب للدوران · Scroll للتقريب", "Click an element to select it, then drag to move · drag to orbit · scroll to zoom")}</div>
      )}

      {busy && (
        <div className="viewer-busy">
          <div className="pulse" />
          <span>{busyText || t("جاري البناء…", "Building…")}</span>
        </div>
      )}
    </div>
  );
});
