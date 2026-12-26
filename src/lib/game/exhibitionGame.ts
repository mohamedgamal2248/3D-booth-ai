import * as THREE from "three";

export type GamePhase = "menu" | "playing" | "won" | "lost";

export interface GameHud {
  phase: GamePhase;
  collected: number;
  total: number;
  timeLeft: number;
  score: number;
  best: number;
  hitFlash: boolean;
}

export interface GameHandle {
  start(): void;
  restart(): void;
  setMove(x: number, z: number): void;
  setLang(lang: "ar" | "en"): void;
  dispose(): void;
}

const BEST_KEY = "booth-ai:game-best";
const TOTAL = 10;
const ROUND_SECONDS = 75;
const PLAYER_R = 0.38;
const SPEED = 4.4;
const HALL = { w: 32, d: 22, h: 6.2 };

type Box = { minX: number; maxX: number; minZ: number; maxZ: number };

interface Badge {
  mesh: THREE.Object3D;
  x: number;
  z: number;
  taken: boolean;
}

interface Robot {
  mesh: THREE.Group;
  axis: "x" | "z";
  min: number;
  max: number;
  speed: number;
  dir: number;
  x: number;
  z: number;
}

const BOOTHS: { x: number; z: number; w: number; d: number; color: number }[] = [
  { x: -10.5, z: -5.2, w: 6.2, d: 4.4, color: 0x1a1a1a },
  { x: -2.4, z: -6.4, w: 5.4, d: 3.6, color: 0x2a2a2a },
  { x: 6.8, z: -5.6, w: 6.6, d: 4.2, color: 0x141414 },
  { x: -9.2, z: 3.4, w: 5.8, d: 3.8, color: 0x222222 },
  { x: 0.6, z: 2.2, w: 4.8, d: 3.4, color: 0x1c1c1c },
  { x: 9.4, z: 3.8, w: 6.4, d: 4.0, color: 0x181818 },
];

const BADGE_SPOTS: [number, number][] = [
  [0, 8.8],
  [-13.4, -0.6],
  [-6.2, -1.4],
  [2.6, -2.2],
  [12.6, -1.2],
  [-13.2, 7.4],
  [-4.4, 7.8],
  [4.8, 7.2],
  [13.4, 8.2],
  [12.8, -8.4],
];
const SPAWN = { x: 0, z: 5.6 };

function loadBest() {
  try {
    return Math.max(0, Number(localStorage.getItem(BEST_KEY) || 0) || 0);
  } catch {
    return 0;
  }
}

function saveBest(n: number) {
  try {
    localStorage.setItem(BEST_KEY, String(n));
  } catch {}
}

function boothBoxes(): Box[] {
  return BOOTHS.map((b) => ({
    minX: b.x - b.w / 2,
    maxX: b.x + b.w / 2,
    minZ: b.z - b.d / 2,
    maxZ: b.z + b.d / 2,
  }));
}

function hitsBox(x: number, z: number, r: number, box: Box) {
  const cx = Math.max(box.minX, Math.min(x, box.maxX));
  const cz = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - cx;
  const dz = z - cz;
  return dx * dx + dz * dz < r * r;
}

function blocked(x: number, z: number, boxes: Box[]) {
  const hw = HALL.w / 2 - 0.55;
  const hd = HALL.d / 2 - 0.55;
  if (x < -hw || x > hw || z < -hd || z > hd) return true;
  return boxes.some((b) => hitsBox(x, z, PLAYER_R, b));
}

function makeFloorTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#1b1d22";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "#2a2e36";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 11);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makePlayer() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.28, 0.72, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.45, metalness: 0.08 }),
  );
  body.position.y = 0.78;
  body.castShadow = true;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xffe0c2, roughness: 0.55 }),
  );
  head.position.y = 1.42;
  head.castShadow = true;
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.08, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2, metalness: 0.6 }),
  );
  visor.position.set(0, 1.44, 0.18);
  const badge = new THREE.Mesh(
    new THREE.CircleGeometry(0.08, 16),
    new THREE.MeshStandardMaterial({ color: 0xf5c542, emissive: 0xf5c542, emissiveIntensity: 0.4 }),
  );
  badge.position.set(0.16, 1.02, 0.26);
  g.add(body, head, visor, badge);
  return g;
}

function makeBooth(b: (typeof BOOTHS)[number]) {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.62, metalness: 0.12 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.35, metalness: 0.4, emissive: 0x6a4e10, emissiveIntensity: 0.25 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(b.w, 0.08, b.d), new THREE.MeshStandardMaterial({ color: 0x3a3428, roughness: 0.8 }));
  floor.position.y = 0.04;
  floor.receiveShadow = true;
  const back = new THREE.Mesh(new THREE.BoxGeometry(b.w, 2.6, 0.12), wallMat);
  back.position.set(0, 1.3, -b.d / 2 + 0.06);
  back.castShadow = true;
  back.receiveShadow = true;
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, b.d), wallMat);
  left.position.set(-b.w / 2 + 0.06, 1.3, 0);
  left.castShadow = true;
  const right = left.clone();
  right.position.x = b.w / 2 - 0.06;
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.1, 0.28, 0.18), accent);
  fascia.position.set(0, 2.72, -b.d / 2 + 0.08);
  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(Math.min(2.2, b.w * 0.45), 0.95, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.4 }),
  );
  counter.position.set(0, 0.52, b.d / 2 - 0.55);
  counter.castShadow = true;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.min(2.4, b.w * 0.5), 1.15),
    new THREE.MeshStandardMaterial({ color: 0x0b1220, emissive: 0x3d6cff, emissiveIntensity: 0.55, roughness: 0.3 }),
  );
  screen.position.set(0, 1.7, -b.d / 2 + 0.14);
  g.add(floor, back, left, right, fascia, counter, screen);
  g.position.set(b.x, 0, b.z);
  return g;
}

function makeBadge() {
  const g = new THREE.Group();
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshStandardMaterial({ color: 0xffd76a, emissive: 0xffc107, emissiveIntensity: 0.85, roughness: 0.25, metalness: 0.55 }),
  );
  gem.castShadow = true;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.035, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe08a, emissiveIntensity: 0.4 }),
  );
  ring.rotation.x = Math.PI / 2;
  g.add(gem, ring);
  return g;
}

function makeRobot() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.42, 0.7),
    new THREE.MeshStandardMaterial({ color: 0xd0d4dc, roughness: 0.35, metalness: 0.45 }),
  );
  body.position.y = 0.38;
  body.castShadow = true;
  const eye = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xff3b3b, emissive: 0xff2020, emissiveIntensity: 0.9 }),
  );
  eye.position.set(0, 0.48, 0.32);
  const lamp = new THREE.PointLight(0xff3030, 0.6, 3.2);
  lamp.position.set(0, 0.7, 0);
  g.add(body, eye, lamp);
  return g;
}

function beep(ctx: AudioContext | null, freq: number, dur: number, type: OscillatorType = "sine", gain = 0.05) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.value = gain;
  o.connect(g);
  g.connect(ctx.destination);
  o.start();
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  o.stop(ctx.currentTime + dur);
}

export function createExhibitionGame(
  canvas: HTMLCanvasElement,
  onHud: (hud: GameHud) => void,
): GameHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c0e14);
  scene.fog = new THREE.Fog(0x0c0e14, 18, 42);

  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 80);
  const boxes = boothBoxes();

  scene.add(new THREE.HemisphereLight(0xb9c7ff, 0x2a2418, 0.55));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.35);
  sun.position.set(8, 14, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 40;
  sun.shadow.camera.left = -20;
  sun.shadow.camera.right = 20;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  scene.add(sun);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(HALL.w, HALL.d),
    new THREE.MeshStandardMaterial({ map: makeFloorTexture(), roughness: 0.88, metalness: 0.04 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.8, side: THREE.DoubleSide });
  const wallH = HALL.h;
  const walls: [number, number, number, number, number][] = [
    [0, wallH / 2, -HALL.d / 2, HALL.w, 0.3],
    [0, wallH / 2, HALL.d / 2, HALL.w, 0.3],
    [-HALL.w / 2, wallH / 2, 0, 0.3, HALL.d],
    [HALL.w / 2, wallH / 2, 0, 0.3, HALL.d],
  ];
  for (const [x, y, z, w, d] of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    scene.add(m);
  }

  for (const b of BOOTHS) {
    scene.add(makeBooth(b));
    const lamp = new THREE.PointLight(0xffe6b0, 1.1, 8);
    lamp.position.set(b.x, 3.4, b.z);
    scene.add(lamp);
  }

  const player = makePlayer();
  scene.add(player);

  const badges: Badge[] = BADGE_SPOTS.map(([x, z]) => {
    const mesh = makeBadge();
    mesh.position.set(x, 1.05, z);
    scene.add(mesh);
    return { mesh, x, z, taken: false };
  });

  const robots: Robot[] = [
    { mesh: makeRobot(), axis: "x", min: -13.5, max: 13.5, speed: 3.1, dir: 1, x: -8, z: -0.4 },
    { mesh: makeRobot(), axis: "z", min: -8.6, max: 8.6, speed: 2.6, dir: -1, x: 4.2, z: 6 },
    { mesh: makeRobot(), axis: "x", min: -12, max: 12, speed: 3.4, dir: -1, x: 6, z: -8.8 },
  ];
  for (const r of robots) {
    r.mesh.position.set(r.x, 0, r.z);
    scene.add(r.mesh);
  }

  const keys = new Set<string>();
  const pad = { x: 0, z: 0 };
  let phase: GamePhase = "menu";
  let collected = 0;
  let timeLeft = ROUND_SECONDS;
  let score = 0;
  let best = loadBest();
  let invuln = 0;
  let hitFlash = 0;
  let yaw = 0;
  let audio: AudioContext | null = null;
  let raf = 0;
  let last = performance.now();
  let disposed = false;
  let lastHud = "";
  const camPos = new THREE.Vector3();
  const look = new THREE.Vector3();

  const emit = () => {
    const hud: GameHud = {
      phase,
      collected,
      total: TOTAL,
      timeLeft,
      score,
      best,
      hitFlash: hitFlash > 0,
    };
    const key = `${hud.phase}|${hud.collected}|${Math.ceil(hud.timeLeft)}|${hud.score}|${hud.best}|${hud.hitFlash ? 1 : 0}`;
    if (key === lastHud) return;
    lastHud = key;
    onHud(hud);
  };

  const resetWorld = () => {
    collected = 0;
    timeLeft = ROUND_SECONDS;
    score = 0;
    invuln = 1.2;
    hitFlash = 0;
    yaw = Math.PI;
    player.position.set(SPAWN.x, 0, SPAWN.z);
    player.rotation.y = yaw;
    for (const b of badges) {
      b.taken = false;
      b.mesh.visible = true;
    }
    robots[0].x = -8;
    robots[0].z = -0.4;
    robots[0].dir = 1;
    robots[1].x = 4.2;
    robots[1].z = 6;
    robots[1].dir = -1;
    robots[2].x = 6;
    robots[2].z = -8.8;
    robots[2].dir = -1;
  };

  const clampCam = (v: THREE.Vector3) => {
    const pad = 0.7;
    v.x = Math.max(-HALL.w / 2 + pad, Math.min(HALL.w / 2 - pad, v.x));
    v.z = Math.max(-HALL.d / 2 + pad, Math.min(HALL.d / 2 - pad, v.z));
    v.y = Math.max(1.6, v.y);
  };

  const followTarget = (playing: boolean) => {
    if (!playing) {
      camPos.set(0, 9.4, 9.4);
      look.set(0, 0.7, -0.6);
      return;
    }
    camPos.set(player.position.x, 4.1, player.position.z + 5.1);
    clampCam(camPos);
    look.set(player.position.x, 1.05, player.position.z - 1.4);
  };

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  };

  const onKey = (e: KeyboardEvent, down: boolean) => {
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k) || e.key.startsWith("Arrow")) {
      e.preventDefault();
    }
    if (down) keys.add(k);
    else keys.delete(k);
    if (down && (k === "enter" || k === " ") && phase !== "playing") start();
  };

  const kd = (e: KeyboardEvent) => onKey(e, true);
  const ku = (e: KeyboardEvent) => onKey(e, false);

  const ensureAudio = () => {
    if (!audio) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) audio = new AC();
    }
    void audio?.resume();
  };

  const finish = (won: boolean) => {
    phase = won ? "won" : "lost";
    score = collected * 100 + Math.max(0, Math.round(timeLeft) * 12);
    if (score > best) {
      best = score;
      saveBest(best);
    }
    beep(audio, won ? 660 : 180, 0.28, won ? "triangle" : "sawtooth", 0.06);
    emit();
  };

  const start = () => {
    ensureAudio();
    resetWorld();
    phase = "playing";
    followTarget(true);
    camera.position.copy(camPos);
    camera.lookAt(look);
    beep(audio, 420, 0.12, "triangle", 0.04);
    emit();
  };

  const tick = (now: number) => {
    if (disposed) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now / 1000;

    for (const b of badges) {
      if (b.taken) continue;
      b.mesh.rotation.y += dt * 1.8;
      b.mesh.position.y = 1.05 + Math.sin(t * 3 + b.x) * 0.12;
    }

    if (phase === "playing") {
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        finish(false);
      } else {
        let ix = pad.x;
        let iz = pad.z;
        if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
        if (keys.has("d") || keys.has("arrowright")) ix += 1;
        if (keys.has("w") || keys.has("arrowup")) iz -= 1;
        if (keys.has("s") || keys.has("arrowdown")) iz += 1;
        const len = Math.hypot(ix, iz);
        if (len > 1) {
          ix /= len;
          iz /= len;
        }
        if (len > 0.08) {
          yaw = Math.atan2(ix, iz);
          player.rotation.y = yaw;
          const nx = player.position.x + ix * SPEED * dt;
          const nz = player.position.z + iz * SPEED * dt;
          if (!blocked(nx, player.position.z, boxes)) player.position.x = nx;
          if (!blocked(player.position.x, nz, boxes)) player.position.z = nz;
        }

        for (const b of badges) {
          if (b.taken) continue;
          const dx = player.position.x - b.x;
          const dz = player.position.z - b.z;
          if (dx * dx + dz * dz < 0.85 * 0.85) {
            b.taken = true;
            b.mesh.visible = false;
            collected += 1;
            beep(audio, 740 + collected * 18, 0.1, "sine", 0.05);
            if (collected >= TOTAL) finish(true);
          }
        }

        invuln = Math.max(0, invuln - dt);
        hitFlash = Math.max(0, hitFlash - dt);
        for (const r of robots) {
          if (r.axis === "x") {
            r.x += r.dir * r.speed * dt;
            if (r.x > r.max || r.x < r.min) {
              r.dir *= -1;
              r.x = Math.max(r.min, Math.min(r.max, r.x));
            }
            r.mesh.rotation.y = r.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
          } else {
            r.z += r.dir * r.speed * dt;
            if (r.z > r.max || r.z < r.min) {
              r.dir *= -1;
              r.z = Math.max(r.min, Math.min(r.max, r.z));
            }
            r.mesh.rotation.y = r.dir > 0 ? 0 : Math.PI;
          }
          r.mesh.position.set(r.x, 0, r.z);
          if (invuln <= 0) {
            const dx = player.position.x - r.x;
            const dz = player.position.z - r.z;
            if (dx * dx + dz * dz < 0.85 * 0.85) {
              invuln = 1.4;
              hitFlash = 0.45;
              timeLeft = Math.max(0, timeLeft - 8);
              beep(audio, 140, 0.18, "square", 0.045);
              if (timeLeft <= 0) finish(false);
            }
          }
        }
      }
      emit();
    } else {
      player.rotation.y += dt * 0.35;
    }

    followTarget(phase === "playing");
    camera.position.lerp(camPos, 1 - Math.pow(0.001, dt));
    camera.lookAt(look);

    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };

  resetWorld();
  resize();
  followTarget(false);
  camera.position.copy(camPos);
  camera.lookAt(look);
  emit();
  window.addEventListener("resize", resize);
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  raf = requestAnimationFrame(tick);

  return {
    start,
    restart: start,
    setMove(x, z) {
      pad.x = x;
      pad.z = z;
    },
    setLang() {},
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      renderer.dispose();
      void audio?.close();
    },
  };
}
