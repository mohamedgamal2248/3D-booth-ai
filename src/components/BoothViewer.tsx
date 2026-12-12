"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { BoothSpec } from "@/lib/schema";
import { buildBooth } from "@/lib/three/buildBooth";
import type { BrandAssets } from "@/lib/three/textures";
import { Icon } from "./Icon";

export type ViewName = "iso" | "iso2" | "front" | "top" | "left" | "right";

export interface BoothViewerHandle {
  getBooth(): THREE.Group | null;
  snapshot(view?: ViewName, width?: number, height?: number): string;
}

interface Props {
  spec: BoothSpec;
  brand: BrandAssets;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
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

const VIEWS: [ViewName, string][] = [
  ["iso", "منظور"],
  ["front", "أمامي"],
  ["top", "علوي"],
  ["left", "يسار"],
  ["right", "يمين"],
];

export const BoothViewer = forwardRef<BoothViewerHandle, Props>(function BoothViewer({ spec, brand, selectedId, onSelect, busy, busyText }, ref) {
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

    // اختيار عنصر بالضغط (من غير سحب)
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      const c = ctx.current;
      if (!c?.booth) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const p = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(p, camera);
      const hits = ray.intersectObject(c.booth, true);
      let id: string | null = null;
      for (const h of hits) {
        let o: THREE.Object3D | null = h.object;
        while (o && !o.userData.elementId) o = o.parent;
        if (o && o.userData.type !== "platform") {
          id = o.userData.elementId;
          break;
        }
      }
      onSelectRef.current(id);
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    let raf = 0;
    const loop = () => {
      controls.update();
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
      renderer.domElement.removeEventListener("pointerup", onUp);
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
    c.helpers.add(dimensionLine(new THREE.Vector3(-W / 2, 0.02, D / 2 + off), new THREE.Vector3(W / 2, 0.02, D / 2 + off), `${W} م`, k, night));
    c.helpers.add(dimensionLine(new THREE.Vector3(W / 2 + off, 0.02, -D / 2), new THREE.Vector3(W / 2 + off, 0.02, D / 2), `${D} م`, k, night));
    const tallest = spec.elements.reduce((m, e) => Math.max(m, e.y + e.height), 0);
    c.helpers.add(dimensionLine(new THREE.Vector3(-W / 2 - off, 0, -D / 2), new THREE.Vector3(-W / 2 - off, tallest, -D / 2), `${Math.round(tallest * 100) / 100} م`, k, night));
    const limit = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, D)), new THREE.LineDashedMaterial({ color: night ? "#ffffff" : "#0a0a0a", dashSize: 0.2, gapSize: 0.14, transparent: true, opacity: 0.25 }));
    limit.computeLineDistances();
    limit.position.y = H / 2;
    c.helpers.add(limit);
    const aisle = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(W + 6, 12), 3), new THREE.MeshStandardMaterial({ color: night ? "#262626" : "#d9d9d9", roughness: 1 }));
    aisle.rotation.x = -Math.PI / 2;
    aisle.position.set(0, 0.0008, D / 2 + 1.6);
    aisle.receiveShadow = true;
    c.helpers.add(aisle);
    const aisleLbl = labelSprite("ممر الزوار", k, night);
    aisleLbl.position.set(0, 0.25, D / 2 + 2.6);
    c.helpers.add(aisleLbl);
    c.human.position.set(W / 2 + 0.9, 0, D / 2 + 0.9);

    const key = `${W}|${D}|${H}`;
    if (footprintKey.current !== key) {
      footprintKey.current = key;
      fit("iso", c.camera, c.controls);
      setViewState("iso");
    }
  }, [spec, brand, night]);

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
    snapshot(v?: ViewName, width = 1600, height = 1000) {
      const c = ctx.current!;
      const prev = { pos: c.camera.position.clone(), target: c.controls.target.clone(), aspect: c.camera.aspect, sel: c.selection.visible };
      const size = c.renderer.getSize(new THREE.Vector2());
      const pr = c.renderer.getPixelRatio();
      c.selection.visible = false;
      c.renderer.setPixelRatio(1);
      c.renderer.setSize(width, height, false);
      c.camera.aspect = width / height;
      c.camera.updateProjectionMatrix();
      if (v) fit(v, c.camera, c.controls);
      c.renderer.render(c.scene, c.camera);
      const url = c.renderer.domElement.toDataURL("image/png");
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
  }));

  const setView = (v: ViewName) => {
    const c = ctx.current;
    if (c) fit(v, c.camera, c.controls);
    setViewState(v);
  };

  return (
    <div className={`viewer ${night ? "is-night" : ""}`}>
      <div ref={mountRef} className="viewer-canvas" />
      <div className="vt vt-top">
        <div className="seg">
          {VIEWS.map(([v, l]) => (
            <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="vt vt-bottom">
        <button className={`tog ${showDims ? "on" : ""}`} onClick={() => setShowDims(!showDims)} title="الأبعاد">
          <Icon name="ruler" /> الأبعاد
        </button>
        <button className={`tog ${showHuman ? "on" : ""}`} onClick={() => setShowHuman(!showHuman)} title="مقياس إنسان">
          <Icon name="person" /> المقياس
        </button>
        <button className={`tog ${autoRotate ? "on" : ""}`} onClick={() => setAutoRotate(!autoRotate)} title="دوران">
          <Icon name="rotate" /> دوران
        </button>
        <button className={`tog ${night ? "on" : ""}`} onClick={() => setNight(!night)} title="إضاءة مسائية">
          <Icon name="moon" /> مسائي
        </button>
      </div>
      <div className="vt-hint">اضغط على أي عنصر لتعديله · اسحب للدوران · Scroll للتقريب</div>
      {busy && (
        <div className="viewer-busy">
          <div className="pulse" />
          <span>{busyText || "جاري البناء…"}</span>
        </div>
      )}
    </div>
  );
});
