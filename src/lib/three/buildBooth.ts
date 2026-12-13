import * as THREE from "three";
import type { BoothElement, BoothSpec } from "../schema";
import { wallTextAnchor } from "../textAnchor";
import { contrastText, floorTexture, graphicTexture, screenTexture, type BrandAssets } from "./textures";

/**
 * يحوّل مواصفات البوث (JSON) لمجسمات Three.js بنفس المقاسات بالضبط.
 * كل عنصر Group مستقل مركزه (x, y, z) ويدور حول Y.
 */

function stdMat(color: string, material: BoothElement["material"], extra: Partial<THREE.MeshPhysicalMaterialParameters> = {}) {
  const base: THREE.MeshPhysicalMaterialParameters = { color: new THREE.Color(color), roughness: 0.6, metalness: 0 };
  switch (material) {
    case "aluminum":
    case "steel":
      Object.assign(base, { metalness: 0.85, roughness: 0.3 });
      break;
    case "glass":
      Object.assign(base, { transmission: 0.9, roughness: 0.05, thickness: 0.02, transparent: true, opacity: 0.35 });
      break;
    case "acrylic":
      Object.assign(base, { roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1 });
      break;
    case "wood_veneer":
    case "laminate_wood":
      Object.assign(base, { roughness: 0.55 });
      break;
    case "fabric_tension":
    case "carpet":
      Object.assign(base, { roughness: 0.95 });
      break;
    case "led":
      Object.assign(base, { roughness: 0.3, metalness: 0.2 });
      break;
  }
  return new THREE.MeshPhysicalMaterial({ ...base, ...extra });
}

function box(w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], y = h / 2) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.y = y;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** مادة صندوق بوجه أمامي (+Z) عليه جرافيك */
function facedMaterials(side: THREE.Material, front: THREE.Material) {
  // ترتيب أوجه BoxGeometry: +x, -x, +y, -y, +z, -z
  return [side, side, side, side, front, side];
}

export interface BuildOptions {
  brand: BrandAssets;
  realLights?: boolean;
}

export function buildBooth(spec: BoothSpec, opts: BuildOptions): THREE.Group {
  const root = new THREE.Group();
  root.name = "booth";
  const { primary, accent } = spec.palette;
  const brand = opts.brand;
  let lightsBudget = opts.realLights === false ? 0 : 6;

  for (const e of spec.elements) {
    const g = new THREE.Group();
    g.name = `${e.type}:${e.id}`;
    g.userData = { elementId: e.id, label: e.label, type: e.type };
    g.position.set(e.x, e.y, e.z);
    g.rotation.y = THREE.MathUtils.degToRad(e.rotationY);
    const W = e.width,
      D = e.depth,
      H = e.height;
    const text = e.text || "";
    const side = stdMat(e.color, e.material);

    switch (e.type) {
      case "platform": {
        const top = new THREE.MeshStandardMaterial({ map: floorTexture(e.material, e.color, W, D), roughness: e.material === "carpet" ? 0.95 : 0.45 });
        const edge = stdMat("#c9ced6", "aluminum");
        const m = box(W, H, D, [edge, edge, top, edge, edge, edge]);
        m.castShadow = false;
        g.add(m);
        break;
      }
      case "wall":
      case "storage_room":
      case "header_fascia":
      case "lightbox":
      case "totem":
      case "column": {
        const isLight = e.type === "lightbox";
        const variant = e.type === "header_fascia" ? "band" : e.type === "lightbox" || e.type === "totem" ? "panel" : "wall";
        let front: THREE.Material = side;
        if (e.graphic || text) {
          const map = graphicTexture(e.id, W, H, {
            bg: e.type === "header_fascia" ? e.color : e.color,
            primary: e.type === "wall" ? primary : e.color,
            accent,
            text: text || brand.companyName,
            sub: e.type === "wall" ? brand.tagline : undefined,
            logo: brand.logo,
            variant,
            anchor: e.type === "wall" ? wallTextAnchor(e, spec) : undefined,
            qr: e.type === "totem" && W >= 0.3 ? brand.qrTotem : undefined,
          });
          front = new THREE.MeshPhysicalMaterial({
            map,
            roughness: isLight ? 0.4 : 0.7,
            emissive: isLight ? new THREE.Color("#ffffff") : new THREE.Color("#000000"),
            emissiveMap: isLight ? map : null,
            emissiveIntensity: isLight ? 0.9 : 0,
          });
        }
        if (e.shape === "cylinder") {
          const c = new THREE.Mesh(new THREE.CylinderGeometry(W / 2, W / 2, H, 48), front);
          c.position.y = H / 2;
          c.castShadow = c.receiveShadow = true;
          g.add(c);
        } else if (e.type === "storage_room") {
          // جسم الغرفة + باب على الجهة الأمامية
          g.add(box(W, H, D, facedMaterials(side, front === side ? side : front)));
          const door = box(0.8, 2.05, 0.02, stdMat(contrastText(e.color) === "#ffffff" ? "#2a2d33" : "#e9ecef", "mdf_painted"), 1.025);
          door.position.set(-W / 2 + 0.55, 1.025, D / 2 + 0.011);
          g.add(door);
          const handle = box(0.03, 0.15, 0.03, stdMat("#b5b8bd", "steel"), 1.0);
          handle.position.set(-W / 2 + 0.85, 1.0, D / 2 + 0.035);
          g.add(handle);
        } else if (e.type === "totem" || e.type === "column") {
          g.add(box(W, H, D, [front, front, side, side, front, front]));
        } else {
          g.add(box(W, H, D, facedMaterials(side, front)));
        }
        if (isLight) {
          const frame = stdMat("#c0c4ca", "aluminum");
          g.add(box(W + 0.04, 0.03, D + 0.01, frame, H + 0.015));
          g.add(box(W + 0.04, 0.03, D + 0.01, frame, -0.015));
        }
        break;
      }
      case "counter": {
        const front = new THREE.MeshPhysicalMaterial({
          map: graphicTexture(e.id, W, H, { bg: e.color, primary: e.color, accent, text: text || brand.companyName, logo: brand.logo, variant: "band", qr: brand.qrCounter }),
          roughness: 0.25,
          clearcoat: 1,
        });
        g.add(box(W, H - 0.04, D, facedMaterials(side, front), (H - 0.04) / 2));
        const top = box(W + 0.06, 0.04, D + 0.06, stdMat("#f7f7f5", "acrylic"), H - 0.02);
        g.add(top);
        // شريط LED سفلي
        const led = box(W - 0.02, 0.02, 0.02, new THREE.MeshStandardMaterial({ color: accent, emissive: new THREE.Color(accent), emissiveIntensity: 2 }), 0.03);
        led.position.z = D / 2 + 0.005;
        g.add(led);
        break;
      }
      case "screen": {
        const bezel = stdMat("#0d0d0f", "led", { roughness: 0.25 });
        const disp = new THREE.MeshStandardMaterial({
          map: screenTexture(primary, accent, brand.companyName),
          emissive: new THREE.Color("#ffffff"),
          emissiveMap: screenTexture(primary, accent, brand.companyName),
          emissiveIntensity: 0.8,
          roughness: 0.15,
        });
        g.add(box(W, H, D, facedMaterials(bezel, bezel)));
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.03, H - 0.03), disp);
        panel.position.set(0, H / 2, D / 2 + 0.001);
        g.add(panel);
        break;
      }
      case "hanging_sign": {
        const map = graphicTexture(e.id, Math.PI * W, H, { bg: e.color, primary: e.color, accent, text: text || brand.companyName, logo: brand.logo, variant: "band" });
        map.wrapS = THREE.RepeatWrapping;
        map.repeat.set(2, 1);
        const mat = new THREE.MeshPhysicalMaterial({ map, side: THREE.DoubleSide, roughness: 0.85 });
        if (e.shape === "square_ring") {
          const m2 = mat.clone();
          m2.map = map.clone();
          m2.map.repeat.set(1, 1);
          m2.map.needsUpdate = true;
          const t = 0.04;
          const sides: [number, number, number, number][] = [
            [0, D / 2, W, 0],
            [0, -D / 2, W, Math.PI],
            [W / 2, 0, D, Math.PI / 2],
            [-W / 2, 0, D, -Math.PI / 2],
          ];
          for (const [sx, sz, len, rot] of sides) {
            const p = box(len, H, t, [side, side, side, side, m2, m2]);
            p.position.set(sx, H / 2, sz);
            p.rotation.y = rot;
            g.add(p);
          }
        } else {
          const c = new THREE.Mesh(new THREE.CylinderGeometry(W / 2, W / 2, H, 64, 1, true), mat);
          c.position.y = H / 2;
          c.castShadow = true;
          g.add(c);
          const rimMat = stdMat("#c0c4ca", "aluminum");
          for (const yy of [0, H]) {
            const rim = new THREE.Mesh(new THREE.TorusGeometry(W / 2, 0.02, 8, 64), rimMat);
            rim.rotation.x = Math.PI / 2;
            rim.position.y = yy;
            g.add(rim);
          }
        }
        // كابلات التعليق
        const cableMat = new THREE.LineBasicMaterial({ color: "#666" });
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const r = e.shape === "square_ring" ? Math.hypot(W, D) / 2 : W / 2;
          const pts = [new THREE.Vector3(Math.cos(a) * r, H, Math.sin(a) * r), new THREE.Vector3(Math.cos(a) * r, H + 3, Math.sin(a) * r)];
          g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableMat));
        }
        break;
      }
      case "shelf": {
        const frame = stdMat(e.color, e.material);
        g.add(box(W, H, 0.03, frame, H / 2).translateZ(-D / 2 + 0.015));
        g.add(box(0.03, H, D, frame).translateX(-W / 2 + 0.015));
        g.add(box(0.03, H, D, frame).translateX(W / 2 - 0.015));
        const n = 4;
        for (let i = 0; i < n; i++) {
          const yy = 0.25 + (i * (H - 0.4)) / (n - 1);
          g.add(box(W - 0.06, 0.025, D - 0.03, frame, yy));
          // منتجات
          for (let k = 0; k < 3; k++) {
            const pm = stdMat(k % 2 ? primary : accent, "acrylic");
            const pr = box(0.14, 0.2, 0.14, pm, yy + 0.11);
            pr.position.x = -W / 3 + (k * W) / 3;
            g.add(pr);
          }
        }
        break;
      }
      case "table": {
        const top = stdMat(e.color, e.material);
        if (e.shape === "cylinder") {
          const t = new THREE.Mesh(new THREE.CylinderGeometry(W / 2, W / 2, 0.04, 48), top);
          t.position.y = H - 0.02;
          t.castShadow = true;
          g.add(t);
        } else g.add(box(W, 0.04, D, top, H - 0.02));
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, H - 0.04, 16), stdMat("#9aa0a6", "steel"));
        leg.position.y = (H - 0.04) / 2;
        g.add(leg);
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 32), stdMat("#9aa0a6", "steel"));
        foot.position.y = 0.01;
        g.add(foot);
        break;
      }
      case "chair": {
        const m = stdMat(e.color, e.material);
        g.add(box(W, 0.06, D, m, 0.46));
        const back = box(W, H - 0.5, 0.05, m, 0.5 + (H - 0.5) / 2);
        back.position.z = -D / 2 + 0.025;
        g.add(back);
        const legM = stdMat("#30343a", "steel");
        for (const [lx, lz] of [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ]) {
          const l = box(0.025, 0.43, 0.025, legM, 0.215);
          l.position.set((lx * (W - 0.05)) / 2, 0.215, (lz * (D - 0.05)) / 2);
          g.add(l);
        }
        break;
      }
      case "plant": {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.4, W * 0.32, H * 0.3, 24), stdMat("#e9e6e1", "acrylic"));
        pot.position.y = H * 0.15;
        pot.castShadow = true;
        g.add(pot);
        const leaf = new THREE.MeshStandardMaterial({ color: e.color, roughness: 0.8, flatShading: true });
        for (let i = 0; i < 5; i++) {
          const s = new THREE.Mesh(new THREE.IcosahedronGeometry(W * (0.32 + (i % 2) * 0.08), 1), leaf);
          s.position.set(Math.sin(i * 1.9) * W * 0.15, H * (0.45 + i * 0.11), Math.cos(i * 1.9) * W * 0.15);
          s.castShadow = true;
          g.add(s);
        }
        break;
      }
      case "spotlight": {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.035, 0.15, 16), stdMat("#1d1f23", "steel"));
        body.rotation.x = Math.PI / 4;
        body.position.set(0, 0.08, 0.05);
        g.add(body);
        const arm = box(0.02, 0.02, 0.3, stdMat("#1d1f23", "steel"), 0.06);
        arm.position.z = -0.12;
        g.add(arm);
        if (lightsBudget > 0) {
          lightsBudget--;
          const sl = new THREE.SpotLight("#fff4e0", 6, 7, Math.PI / 5, 0.6, 1.4);
          sl.position.set(0, 0.05, 0.1);
          sl.target.position.set(0, -2.5, -0.6);
          g.add(sl);
          g.add(sl.target);
        }
        break;
      }
      case "brochure_stand": {
        const m = stdMat(e.color, "acrylic", { transparent: true, opacity: 0.85 });
        g.add(box(W, H, 0.02, m).translateZ(-D / 2 + 0.01));
        for (let i = 0; i < 4; i++) {
          const p = box(W - 0.02, 0.22, 0.04, m, 0.4 + i * 0.25);
          p.position.z = -D / 2 + 0.06;
          g.add(p);
          const b = box(W - 0.08, 0.2, 0.01, stdMat(i % 2 ? primary : accent, "pvc_print"), 0.45 + i * 0.25);
          b.position.z = -D / 2 + 0.05;
          g.add(b);
        }
        break;
      }
      default:
        g.add(box(W, H, D, side));
    }
    root.add(g);
  }
  return root;
}
