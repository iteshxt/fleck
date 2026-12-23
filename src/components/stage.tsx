'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './stage.module.css';

export interface View {
  key: string;
  kind: 'image' | 'video';
  original: string;
  /** Null while the file is still being worked on. */
  clean: string | null;
  width: number;
  height: number;
  /** Where the logo was, in picture pixels. Null when there was none. */
  box: { x: number; y: number; width: number; height: number } | null;
  /** Fill the frame (our own picture) or show all of it (the visitor's). */
  fill?: boolean;
  alt: string;
}

const inStar = (u: number, v: number) => Math.abs(u) ** 0.6 + Math.abs(v) ** 0.6 < 1;

/** Breaks the logo into specks that drift away. Returns a function that stops it. */
function scatter(canvas: HTMLCanvasElement, frame: DOMRect, x: number, y: number, radius: number): () => void {
  const ratio = devicePixelRatio || 1;
  const ctx = canvas.getContext('2d')!;
  canvas.width = frame.width * ratio;
  canvas.height = frame.height * ratio;
  const bits: { x: number; y: number; r: number; vx: number; vy: number; delay: number; warm: boolean }[] = [];
  while (bits.length < 150) {
    const u = Math.random() * 2 - 1;
    const v = Math.random() * 2 - 1;
    if (!inStar(u, v)) continue;
    bits.push({
      x: x + u * radius, y: y + v * radius, r: Math.max(1.1, radius * (0.05 + 0.07 * Math.random())),
      vx: -(0.25 + Math.random() * 1.1), vy: -(0.3 + Math.random() * 1.3), delay: (u + 1) * 190 + Math.random() * 160, warm: Math.random() < 0.62,
    });
  }
  const start = performance.now();
  let id = 0;
  const draw = (now: number) => {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, frame.width, frame.height);
    let alive = false;
    for (const b of bits) {
      const age = Math.max(0, now - start - b.delay);
      const life = 1 - age / 1900;
      if (life <= 0) continue;
      alive = true;
      const t = age / 16;
      ctx.globalAlpha = Math.min(1, life * 1.4) * (b.warm && age > 0 ? 1 : 0.75);
      ctx.fillStyle = b.warm && age > 0 ? '#ff6b35' : '#eef2f4';
      ctx.beginPath();
      ctx.arc(b.x + b.vx * t + Math.sin(age / 260 + b.delay) * 5 * (1 - life), b.y + b.vy * t * (1 + age / 2600), b.r * (0.4 + 0.6 * life), 0, 7);
      ctx.fill();
    }
    if (alive) id = requestAnimationFrame(draw);
    else ctx.clearRect(0, 0, frame.width, frame.height);
  };
  id = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(id);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
}

const ready = (el: HTMLImageElement | HTMLVideoElement) =>
  el instanceof HTMLImageElement
    ? el.decode().catch(() => {})
    : new Promise<void>((resolve) => {
        if (el.readyState >= 2) return resolve();
        el.addEventListener('loadeddata', () => resolve(), { once: true });
        el.addEventListener('error', () => resolve(), { once: true });
      });

export function Stage({ view, delay = 250 }: { view: View; delay?: number }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const original = useRef<HTMLImageElement & HTMLVideoElement>(null);
  const clean = useRef<HTMLImageElement & HTMLVideoElement>(null);
  const [revealed, setRevealed] = useState(false);
  const [holding, setHolding] = useState(false);

  useEffect(() => {
    setRevealed(false);
    setHolding(false);
    if (!view.clean) return;
    let stopped = false;
    let stop: (() => void) | undefined;
    let timer = 0;
    void Promise.all([ready(original.current!), ready(clean.current!)]).then(() => {
      if (stopped) return;
      timer = window.setTimeout(() => {
        setRevealed(true);
        const { box } = view;
        if (!box || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const rect = frame.current!.getBoundingClientRect();
        const scale = (view.fill ? Math.max : Math.min)(rect.width / view.width, rect.height / view.height);
        const align = view.fill ? 1 : 0.5;
        stop = scatter(
          canvas.current!, rect,
          (rect.width - view.width * scale) * align + (box.x + box.width / 2) * scale,
          (rect.height - view.height * scale) * align + (box.y + box.height / 2) * scale,
          (box.width / 2) * scale,
        );
      }, delay);
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
      stop?.();
    };
  }, [view, delay]);

  const hold = (on: boolean) => {
    setHolding(on);
    if (view.kind !== 'video') return;
    // Same moment in both, so the comparison is fair
    const from = clean.current!;
    const to = original.current!;
    if (on) {
      to.currentTime = from.currentTime;
      if (!from.paused) void to.play().catch(() => {});
    } else to.pause();
  };

  const showOriginal = holding || !revealed;
  return (
    <div ref={frame} className={styles.stage} data-fill={!!view.fill}>
      {view.kind === 'image' ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {view.clean && <img key={`c${view.key}`} ref={clean} src={view.clean} alt={view.alt} className={styles.media} />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={`o${view.key}`} ref={original} src={view.original} alt={view.clean ? '' : view.alt} fetchPriority="high" className={`${styles.media} ${styles.original}`} data-shown={showOriginal} data-instant={revealed} />
        </>
      ) : (
        <>
          {view.clean && <video key={`c${view.key}`} ref={clean} src={view.clean} aria-label={view.alt} className={styles.media} controls playsInline loop preload="auto" />}
          <video key={`o${view.key}`} ref={original} src={view.original} aria-hidden="true" tabIndex={-1} className={`${styles.media} ${styles.original}`} data-shown={showOriginal} data-instant={revealed} muted playsInline loop preload="auto" />
        </>
      )}
      <canvas ref={canvas} className={styles.specks} aria-hidden="true" />
      {view.clean && view.box && (
        <button
          type="button"
          className={styles.hold}
          data-video={view.kind === 'video'}
          aria-pressed={holding}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            hold(true);
          }}
          onPointerUp={() => hold(false)}
          onPointerCancel={() => hold(false)}
          onKeyDown={(e) => {
            if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat) return;
            e.preventDefault();
            hold(true);
          }}
          onKeyUp={() => hold(false)}
          onBlur={() => holding && hold(false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          Hold to see the original
        </button>
      )}
    </div>
  );
}
