"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { BoothSpec } from "@/lib/schema";
import { buildBooth } from "@/lib/three/buildBooth";
import type { BrandAssets } from "@/lib/three/textures";

export type ViewName = "iso" | "iso2" | "front" | "top" | "left" | "right";

export interface BoothViewerHandle {
  getBooth(): THREE.Group | null;
  snapshot(view?: ViewName, width?: number, height?: number): string;
}

interface Props {
  spec: BoothSpec;
  brand: BrandAssets;
}

function labelSprite(text: string, color = "#0b5cff", k = 1) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.beginPath();
  ctx.roundRect(4, 8, 248, 48, 12);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = "bold 28px Tahoma, Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.scale.set(1.0 * k, 0.25 * k, 1);
  s.renderOrder = 10;
  return s;
}

function dimensionLine(a: THREE.Vector3, b: THREE.Vector3, text: string, k = 1) {
  const g = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: "#0b5cff", depthTest: false });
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
  const s = labelSprite(text, "#0b5cff", k);
  s.position.copy(a.clone().add(b).multiplyScalar(0.5)).add(new THREE.Vector3(0, 0.18 * k, 0));
  g.add(s);
  return g;
}

function humanFigure() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: "#8a929c", roughness: 0.8 });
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

export const BoothViewer = forwardRef<BoothViewerHandle, Props>(function BoothViewer({ spec, brand }, ref) {
  const mountRef = useRef<HTMLDivElement>(null);
  const ctx = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    booth: THREE.Group | null;
    helpers: THREE.Group;
    human: THREE.Group;
  } | null>(null);
  const [showDims, setShowDims] = useState(true);
  const [showHuman, setShowHuman] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [night, setNight] = useState(false);

  const fit = (view: ViewName, cam: THREE.PerspectiveCamera, controls: OrbitControls) => {
    const { width: W, depth: D, maxHeight: H } = spec.footprint;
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
    cam.position.copy(pos[view]);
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
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#e9edf2");
    scene.fog = new THREE.Fog("#e9edf2", 30, 70);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const camera = new THREE.PerspectiveCamera(42, mount.clientWidth / mount.clientHeight, 0.05, 300);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.minDistance = 1.5;
    controls.maxDistance = 60;

    // أرضية القاعة + الممر
    const hall = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: "#cfd4da", roughness: 0.9 }));
    hall.rotation.x = -Math.PI / 2;
    hall.position.y = -0.001;
    hall.receiveShadow = true;
    hall.name = "hall-floor";
    scene.add(hall);
    const grid = new THREE.GridHelper(60, 60, "#b8bec6", "#c6ccd3");
    grid.position.y = 0.0005;
    grid.name = "grid";
    scene.add(grid);

    const hemi = new THREE.HemisphereLight("#ffffff", "#9aa3ad", 1.1);
    hemi.name = "hemi";
    scene.add(hemi);
    const sun = new THREE.DirectionalLight("#ffffff", 1.8);
    sun.name = "sun";
    sun.position.set(8, 14, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -15;
    sun.shadow.camera.right = 15;
    sun.shadow.camera.top = 15;
    sun.shadow.camera.bottom = -15;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);

    const helpers = new THREE.Group();
    helpers.name = "helpers";
    scene.add(helpers);
    const human = humanFigure();
    scene.add(human);

    ctx.current = { renderer, scene, camera, controls, booth: null, helpers, human };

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
      controls.dispose();
      pmrem.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      ctx.current = null;
    };
  }, []);

  // إعادة بناء البوث عند تغيير المواصفات
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    if (c.booth) {
      c.scene.remove(c.booth);
      c.booth.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
        }
      });
    }
    const booth = buildBooth(spec, { brand });
    c.scene.add(booth);
    c.booth = booth;

    // خطوط الأبعاد
    c.helpers.clear();
    const { width: W, depth: D, maxHeight: H } = spec.footprint;
    const off = 0.5;
    const k = Math.min(3, Math.max(0.9, Math.max(W, D) / 5));
    c.helpers.add(dimensionLine(new THREE.Vector3(-W / 2, 0.02, D / 2 + off), new THREE.Vector3(W / 2, 0.02, D / 2 + off), `${W} م`, k));
    c.helpers.add(dimensionLine(new THREE.Vector3(W / 2 + off, 0.02, -D / 2), new THREE.Vector3(W / 2 + off, 0.02, D / 2), `${D} م`, k));
    const tallest = spec.elements.reduce((m, e) => Math.max(m, e.y + e.height), 0);
    c.helpers.add(dimensionLine(new THREE.Vector3(-W / 2 - off, 0, -D / 2), new THREE.Vector3(-W / 2 - off, tallest, -D / 2), `${Math.round(tallest * 100) / 100} م`, k));
    // حدود أقصى ارتفاع
    const limit = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, D)),
      new THREE.LineDashedMaterial({ color: "#ff5b5b", dashSize: 0.2, gapSize: 0.12, transparent: true, opacity: 0.5 }),
    );
    limit.computeLineDistances();
    limit.position.y = H / 2;
    c.helpers.add(limit);
    // الممر
    const aisle = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(W + 6, 12), 3), new THREE.MeshStandardMaterial({ color: "#b9c0c8", roughness: 1 }));
    aisle.rotation.x = -Math.PI / 2;
    aisle.position.set(0, 0.0008, D / 2 + 1.6);
    aisle.receiveShadow = true;
    c.helpers.add(aisle);
    const aisleLbl = labelSprite("ممر الزوار", "#555", k);
    aisleLbl.position.set(0, 0.25, D / 2 + 2.6);
    c.helpers.add(aisleLbl);

    c.human.position.set(W / 2 + 0.9, 0, D / 2 + 0.9);
    fit("iso", c.camera, c.controls);
  }, [spec, brand]);

  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    c.helpers.visible = showDims;
    c.human.visible = showHuman;
    c.controls.autoRotate = autoRotate;
    c.controls.autoRotateSpeed = 0.8;
    const hemi = c.scene.getObjectByName("hemi") as THREE.HemisphereLight;
    const sun = c.scene.getObjectByName("sun") as THREE.DirectionalLight;
    hemi.intensity = night ? 0.25 : 1.1;
    sun.intensity = night ? 0.25 : 1.8;
    c.scene.background = new THREE.Color(night ? "#1a1d23" : "#e9edf2");
    (c.scene.fog as THREE.Fog).color.set(night ? "#1a1d23" : "#e9edf2");
    c.renderer.toneMappingExposure = night ? 1.25 : 1.0;
  }, [showDims, showHuman, autoRotate, night]);

  useImperativeHandle(ref, () => ({
    getBooth: () => ctx.current?.booth ?? null,
    snapshot(view?: ViewName, width = 1600, height = 1000) {
      const c = ctx.current!;
      const prev = { pos: c.camera.position.clone(), target: c.controls.target.clone(), aspect: c.camera.aspect };
      const size = c.renderer.getSize(new THREE.Vector2());
      const pr = c.renderer.getPixelRatio();
      c.renderer.setPixelRatio(1);
      c.renderer.setSize(width, height, false);
      c.camera.aspect = width / height;
      c.camera.updateProjectionMatrix();
      if (view) fit(view, c.camera, c.controls);
      c.renderer.render(c.scene, c.camera);
      const url = c.renderer.domElement.toDataURL("image/png");
      c.renderer.setPixelRatio(pr);
      c.renderer.setSize(size.x, size.y);
      c.camera.aspect = prev.aspect;
      c.camera.updateProjectionMatrix();
      c.camera.position.copy(prev.pos);
      c.controls.target.copy(prev.target);
      c.controls.update();
      return url;
    },
  }));

  const setView = (v: ViewName) => {
    const c = ctx.current;
    if (c) fit(v, c.camera, c.controls);
  };

  return (
    <div className="viewer">
      <div ref={mountRef} className="viewer-canvas" />
      <div className="viewer-toolbar">
        {(
          [
            ["iso", "منظور"],
            ["front", "أمامي"],
            ["top", "علوي"],
            ["left", "يسار"],
            ["right", "يمين"],
          ] as [ViewName, string][]
        ).map(([v, l]) => (
          <button key={v} onClick={() => setView(v)}>
            {l}
          </button>
        ))}
        <span className="sep" />
        <label>
          <input type="checkbox" checked={showDims} onChange={(e) => setShowDims(e.target.checked)} /> الأبعاد
        </label>
        <label>
          <input type="checkbox" checked={showHuman} onChange={(e) => setShowHuman(e.target.checked)} /> مقياس إنسان
        </label>
        <label>
          <input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} /> دوران
        </label>
        <label>
          <input type="checkbox" checked={night} onChange={(e) => setNight(e.target.checked)} /> إضاءة مسائية
        </label>
      </div>
    </div>
  );
});
