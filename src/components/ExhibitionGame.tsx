"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLang } from "./LangProvider";
import { createExhibitionGame, type GameHandle, type GameHud } from "@/lib/game/exhibitionGame";

const IDLE: GameHud = { phase: "menu", collected: 0, total: 10, timeLeft: 75, score: 0, best: 0, hitFlash: false };

export function ExhibitionGame() {
  const { t, lang, setLang } = useLang();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<GameHandle | null>(null);
  const stickRef = useRef<HTMLDivElement>(null);
  const [hud, setHud] = useState<GameHud>(IDLE);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const game = createExhibitionGame(canvas, setHud);
    gameRef.current = game;
    return () => {
      game.dispose();
      gameRef.current = null;
    };
  }, []);

  const moveStick = useCallback((clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let dx = (clientX - cx) / (r.width / 2);
    let dy = (clientY - cy) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    setKnob({ x: dx, y: dy });
    gameRef.current?.setMove(dx, dy);
  }, []);

  const endStick = useCallback(() => {
    setKnob({ x: 0, y: 0 });
    gameRef.current?.setMove(0, 0);
  }, []);

  const playing = hud.phase === "playing";
  const ended = hud.phase === "won" || hud.phase === "lost";
  const time = Math.ceil(hud.timeLeft);

  return (
    <div className={`game-root${hud.hitFlash ? " hit" : ""}`} dir={lang === "ar" ? "rtl" : "ltr"}>
      <canvas ref={canvasRef} className="game-canvas" />

      <header className="game-top">
        <Link href="/" className="game-back">
          {t("الاستوديو", "Studio")}
        </Link>
        <div className="game-brand">
          <b>{t("سباق الشارات", "Badge Rush")}</b>
          <span>{t("لعبة Three.js داخل صالة المعرض", "A Three.js game inside the exhibition hall")}</span>
        </div>
        <button className="lang-btn" onClick={() => setLang(lang === "ar" ? "en" : "ar")} aria-label={lang === "ar" ? "Switch to English" : "التبديل إلى العربية"}>
          {lang === "ar" ? "EN" : "ع"}
        </button>
      </header>

      {playing && (
        <div className="game-hud" aria-live="polite">
          <div>
            <small>{t("الشارات", "Badges")}</small>
            <b>
              {hud.collected}/{hud.total}
            </b>
          </div>
          <div className={time <= 10 ? "warn" : ""}>
            <small>{t("الوقت", "Time")}</small>
            <b>{time}</b>
          </div>
          <div>
            <small>{t("أفضل نتيجة", "Best")}</small>
            <b>{hud.best}</b>
          </div>
        </div>
      )}

      {playing && (
        <div
          ref={stickRef}
          className="game-stick"
          onPointerDown={(e) => {
            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
            moveStick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) moveStick(e.clientX, e.clientY);
          }}
          onPointerUp={endStick}
          onPointerCancel={endStick}
          aria-label={t("عصا التحكم", "Joystick")}
        >
          <i style={{ transform: `translate(${knob.x * 28}px, ${knob.y * 28}px)` }} />
        </div>
      )}

      {playing && <p className="game-hint">{t("W A S D أو الأسهم · أو اسحب العصا", "W A S D or arrows · or drag the stick")}</p>}

      {(hud.phase === "menu" || ended) && (
        <div className="game-overlay">
          <div className="game-card">
            <p className="game-kicker">{t("لعبة المعرض", "Exhibition game")}</p>
            <h1>{hud.phase === "won" ? t("جمعت كل الشارات!", "You collected every badge!") : hud.phase === "lost" ? t("انتهى الوقت", "Time is up") : t("سباق الشارات", "Badge Rush")}</h1>
            <p>
              {ended
                ? t(`النتيجة ${hud.score} · أفضل نتيجة ${hud.best}`, `Score ${hud.score} · Best ${hud.best}`)
                : t(
                    "امشِ في صالة المعرض واجمع 10 شارات ذهبية قبل انتهاء الوقت. روبوتات النظافة تخصم 8 ثوانٍ لو لمستك.",
                    "Walk the exhibition hall and collect 10 gold badges before time runs out. Cleaning robots cost 8 seconds if they touch you.",
                  )}
            </p>
            <button className="btn primary" onClick={() => gameRef.current?.start()}>
              {ended ? t("العب مرة أخرى", "Play again") : t("ابدأ اللعب", "Start game")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
