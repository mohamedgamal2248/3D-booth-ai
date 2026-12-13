"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";

/**
 * عرض البوث في الواقع المعزز (AR) بدون أي خدمة خارجية:
 * - iPhone / iPad: تصدير USDZ وفتحه في AR Quick Look
 * - Android (Chrome): جلسة WebXR مع اكتشاف الأرض (hit-test) والضغط للتثبيت
 */

interface Props {
  open: boolean;
  onClose: () => void;
  getBooth: () => THREE.Group | null;
  onShareLink: () => void;
}

type Support = { quickLook: boolean; webxr: boolean };

export function ArDialog({ open, onClose, getBooth, onShareLink }: Props) {
  const { t } = useLang();
  const [support, setSupport] = useState<Support | null>(null);
  const [scale, setScale] = useState<"real" | "model">("real");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!open) return;
    setErr(null);
    const a = document.createElement("a");
    const quickLook = !!a.relList?.supports?.("ar");
    const xr = (navigator as Navigator & { xr?: { isSessionSupported(m: string): Promise<boolean> } }).xr;
    (xr ? xr.isSessionSupported("immersive-ar").catch(() => false) : Promise.resolve(false)).then((webxr) => setSupport({ quickLook, webxr }));
  }, [open]);

  useEffect(() => () => stopRef.current?.(), []);

  if (!open) return null;

  const prepared = () => {
    const booth = getBooth();
    if (!booth) throw new Error(t("العارض غير جاهز", "The viewer isn’t ready"));
    const g = booth.clone(true);
    // من غير أضواء السبوت (AR بيستخدم إضاءة المكان)
    g.traverse((o) => {
      if ((o as THREE.Light).isLight) o.visible = false;
    });
    if (scale === "model") g.scale.setScalar(1 / 20);
    return g;
  };

  async function quickLook() {
    setBusy(true);
    setErr(null);
    try {
      const { USDZExporter } = await import("three/examples/jsm/exporters/USDZExporter.js");
      const scene = new THREE.Scene();
      scene.add(prepared());
      const bytes = await new USDZExporter().parseAsync(scene);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "model/vnd.usdz+zip" }));
      const a = document.createElement("a");
      a.rel = "ar";
      a.href = url;
      a.appendChild(document.createElement("img"));
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function downloadUsdz() {
    setBusy(true);
    try {
      const { USDZExporter } = await import("three/examples/jsm/exporters/USDZExporter.js");
      const scene = new THREE.Scene();
      scene.add(prepared());
      const bytes = await new USDZExporter().parseAsync(scene);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "model/vnd.usdz+zip" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `booth-${scale === "real" ? "real-size" : "1-20"}.usdz`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function webxr() {
    setErr(null);
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    if (!xr) return;
    let session: XRSession | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    let ready = false;
    try {
      const root = overlay.current!;
      session = await xr.requestSession("immersive-ar", { requiredFeatures: ["hit-test"], optionalFeatures: ["dom-overlay"], domOverlay: { root } } as XRSessionInit);
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(window.devicePixelRatio);
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType("local");
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 100);
      scene.add(new THREE.HemisphereLight("#ffffff", "#bbbbbb", 2.2));
      const sun = new THREE.DirectionalLight("#ffffff", 1.4);
      sun.position.set(2, 5, 3);
      scene.add(sun);
      const model = prepared();
      model.visible = false;
      scene.add(model);
      const reticle = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.16, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
      reticle.matrixAutoUpdate = false;
      reticle.visible = false;
      scene.add(reticle);
      await renderer.xr.setSession(session);
      const viewer = await session.requestReferenceSpace("viewer");
      const hitSource = await session.requestHitTestSource?.({ space: viewer });
      if (!hitSource) throw new Error(t("جهازك مش بيدعم اكتشاف الأرض في AR", "Your device doesn’t support floor detection in AR"));
      const r = renderer;
      const sess = session;
      const controller = renderer.xr.getController(0);
      controller.addEventListener("select", () => {
        if (!reticle.visible) return;
        model.position.setFromMatrixPosition(reticle.matrix);
        // البوث يبص ناحية الكاميرا
        const cam = r.xr.getCamera();
        const dir = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld).sub(model.position);
        model.rotation.y = Math.atan2(dir.x, dir.z);
        model.visible = true;
      });
      scene.add(controller);
      r.setAnimationLoop((_, frame) => {
        if (frame) {
          const space = r.xr.getReferenceSpace();
          const hits = space ? frame.getHitTestResults(hitSource) : [];
          if (hits.length && space) {
            const pose = hits[0].getPose(space);
            if (pose) {
              reticle.visible = true;
              reticle.matrix.fromArray(pose.transform.matrix);
            }
          } else reticle.visible = false;
        }
        r.render(scene, camera);
      });
      const stop = () => {
        r.setAnimationLoop(null);
        hitSource.cancel();
        r.dispose();
        stopRef.current = null;
      };
      stopRef.current = () => sess.end().catch(() => {});
      sess.addEventListener("end", stop);
      ready = true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      // لو حصل خطأ في النص: نقفل الجلسة ونحرر الـ GPU بدل ما يفضلوا معلقين
      if (!ready) {
        renderer?.setAnimationLoop(null);
        renderer?.dispose();
        session?.end().catch(() => {});
      }
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal ar-modal" role="dialog" aria-modal="true" aria-labelledby="ar-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="ar-title">{t("شوف البوث في مكانك (AR)", "See the booth in your space (AR)")}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t("إغلاق", "Close")}>
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">
          <div className="field-label">{t("الحجم", "Scale")}</div>
          <div className="seg full" style={{ marginBottom: 14 }}>
            <button className={scale === "real" ? "on" : ""} onClick={() => setScale("real")}>
              {t("الحجم الحقيقي", "Real size")}
            </button>
            <button className={scale === "model" ? "on" : ""} onClick={() => setScale("model")}>
              {t("ماكيت 1:20 على الترابيزة", "1:20 tabletop model")}
            </button>
          </div>
          {!support ? (
            <p className="hint">{t("بنشوف إمكانيات جهازك…", "Checking your device…")}</p>
          ) : support.quickLook ? (
            <button className="btn primary block" onClick={quickLook} disabled={busy}>
              <Icon name="ar" /> {busy ? t("بنجهّز النموذج…", "Preparing the model…") : t("افتح في AR", "Open in AR")}
            </button>
          ) : support.webxr ? (
            <button className="btn primary block" onClick={webxr}>
              <Icon name="ar" /> {t("ابدأ AR — وجّه الكاميرا للأرض واضغط للتثبيت", "Start AR — point at the floor and tap to place")}
            </button>
          ) : (
            <div className="ar-help">
              <p>{t("الـ AR بيشتغل على الموبايل: iPhone (Safari) أو Android (Chrome). افتح المشروع على موبايلك بأي طريقة من دول:", "AR runs on phones: iPhone (Safari) or Android (Chrome). Open the project on your phone in one of these ways:")}</p>
              <ol>
                <li>
                  {t("انسخ رابط المشاركة وابعته لموبايلك، وبعدين اضغط", "Copy the share link, send it to your phone, then tap")} <b>AR</b> {t("من هناك.", "there.")}{" "}
                  <button className="link-btn" onClick={onShareLink}>
                    {t("انسخ الرابط", "Copy link")}
                  </button>
                </li>
                <li>
                  {t("أو نزّل ملف USDZ وافتحه على iPhone مباشرة.", "Or download the USDZ file and open it on an iPhone.")}{" "}
                  <button className="link-btn" onClick={downloadUsdz} disabled={busy}>
                    {busy ? t("جاري التجهيز…", "Preparing…") : t("تنزيل USDZ", "Download USDZ")}
                  </button>
                </li>
              </ol>
            </div>
          )}
          {err && <p className="err-text">{err}</p>}
        </div>
      </div>
      <div ref={overlay} className="ar-overlay">
        <button className="btn" onClick={() => stopRef.current?.()}>
          {t("خروج من AR", "Exit AR")}
        </button>
      </div>
    </div>
  );
}
