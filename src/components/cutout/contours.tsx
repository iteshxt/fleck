'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { hush, type Phase } from '@/lib/quiet';
import type { Outline } from '@/workers/cutout.worker';

const CELL = 15;
const GAP = 34;

/** Distance of every cell to the shape, in cells. Two passes, good enough for lines behind a page. */
function distances(inside: Uint8Array, w: number, h: number): Float32Array {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = inside[i] ? 0 : 1e6;
  const best = (i: number, x: number, y: number, dx: number, dy: number, cost: number) => {
    const [a, b] = [x + dx, y + dy];
    if (a >= 0 && b >= 0 && a < w && b < h) d[i] = Math.min(d[i]!, d[b * w + a]! + cost);
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const [dx, dy, c] of [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414]] as const) best(y * w + x, x, y, dx, dy, c);
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) for (const [dx, dy, c] of [[1, 0, 1], [0, 1, 1], [1, 1, 1.414], [-1, 1, 1.414]] as const) best(y * w + x, x, y, dx, dy, c);
  // Rounder further out, like ripples
  for (let n = 0; n < 5; n++) {
    const s = d.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (s[i]! > 0.5) d[i] = (s[i]! * 2 + s[i - 1]! + s[i + 1]! + s[i - w]! + s[i + w]!) / 6;
    }
  }
  return d;
}

interface Props {
  /** Null while nothing is cut out */
  outline: Outline | null;
  /** The element the outline fills */
  frame: RefObject<HTMLElement | null>;
  phase: Phase;
  className?: string;
}

/**
 * Lines around the picture, like ripples. While the background is removed warm waves run outwards through them, and in
 * the end they take the shape of what was cut out and come to rest.
 */
export function Contours({ outline, frame, phase, className }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ outline, phase });

  useEffect(() => {
    live.current = { outline, phase };
    canvas.current?.dispatchEvent(new Event('change'));
  }, [outline, phase]);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let field: Float32Array | null = null;
    let [cols, rows, ratio, id, last, flow, speed, timer] = [0, 0, 1, 0, 0, 0, 1, 0];
    let [warm, rest] = [0, 0];
    let onScreen = true;

    const shape = () => {
      const { outline: o } = live.current;
      const own = el.getBoundingClientRect();
      const box = frame.current?.getBoundingClientRect();
      if (!own.width || !box) return;
      cols = Math.ceil(own.width / CELL) + 1;
      rows = Math.ceil(own.height / CELL) + 1;
      const inside = new Uint8Array(cols * rows);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const u = (own.left + x * CELL - box.left) / box.width;
        const v = (own.top + y * CELL - box.top) / box.height;
        if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
        // Without a shape the lines go around the frame itself
        inside[y * cols + x] = o ? +(o.data[Math.floor(v * o.height) * o.width + Math.floor(u * o.width)]! > 0.5) : 1;
      }
      field = inside.some(Boolean) ? distances(inside, cols, rows) : null;
      draw();
    };
    const draw = () => {
      const [w, h] = [el.width / ratio, el.height / ratio];
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (!field) return;
      const f = field;
      const far = Math.hypot(w, h) * 0.62;
      const { color: plain, borderTopColor: ember } = getComputedStyle(el);
      const beat = last / 1000;
      ctx.lineJoin = 'round';
      for (let level = (flow % GAP) + 6; level < far; level += GAP) {
        const at = level / CELL;
        ctx.beginPath();
        for (let y = 0; y < rows - 1; y++) for (let x = 0; x < cols - 1; x++) {
          const i = y * cols + x;
          const [a, b, c, d] = [f[i]! - at, f[i + 1]! - at, f[i + cols + 1]! - at, f[i + cols]! - at];
          const kind = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
          if (kind === 0 || kind === 15) continue;
          const px = x * CELL;
          const py = y * CELL;
          const top = [px + (a / (a - b)) * CELL, py] as const;
          const right = [px + CELL, py + (b / (b - c)) * CELL] as const;
          const bottom = [px + (d / (d - c)) * CELL, py + CELL] as const;
          const left = [px, py + (a / (a - d)) * CELL] as const;
          const line = (p: readonly [number, number], q: readonly [number, number]) => {
            ctx.moveTo(p[0], p[1]);
            ctx.lineTo(q[0], q[1]);
          };
          if (kind === 1 || kind === 14) line(left, bottom);
          else if (kind === 2 || kind === 13) line(bottom, right);
          else if (kind === 3 || kind === 12) line(left, right);
          else if (kind === 4 || kind === 11) line(top, right);
          else if (kind === 6 || kind === 9) line(top, bottom);
          else if (kind === 7 || kind === 8) line(left, top);
          else {
            line(left, kind === 5 ? top : bottom);
            line(right, kind === 5 ? bottom : top);
          }
        }
        const t = level / far;
        ctx.strokeStyle = plain;
        ctx.globalAlpha = Math.min(1, level / 26);
        ctx.lineWidth = 2.2 - t * 0.6;
        ctx.stroke();
        // Waves while it works. Afterwards a little of their colour stays
        const glow = Math.max(warm * Math.max(0, Math.cos((level - beat * 260) / 120)) ** 5, rest * (0.32 + 0.12 * Math.sin(beat * 0.9 - level / 90)));
        if (glow < 0.02) continue;
        ctx.strokeStyle = ember;
        ctx.globalAlpha = Math.min(1, glow);
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      hush(ctx, w, h);
    };
    const step = (now: number) => {
      id = onScreen && !document.hidden && !still.matches ? requestAnimationFrame(step) : 0;
      if (now - last < 40) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { phase } = live.current;
      speed += ((phase === 'working' ? 4 : phase === 'done' ? 0.35 : 1) - speed) * 0.08;
      warm += ((phase === 'working' ? 1 : 0) - warm) * 0.08;
      rest += ((phase === 'done' ? 1 : 0) - rest) * 0.05;
      flow = (flow + dt * 7 * speed) % (GAP * 1000);
      draw();
    };
    const wake = () => {
      if (!id && onScreen && !document.hidden && !still.matches) id = requestAnimationFrame(step);
      else if (still.matches) draw();
    };
    const change = () => {
      // The frame moves to its new shape first
      clearTimeout(timer);
      shape();
      timer = window.setTimeout(shape, 560);
      wake();
    };
    const size = new ResizeObserver(() => {
      ratio = Math.min(1.5, devicePixelRatio || 1);
      el.width = Math.round(el.clientWidth * ratio);
      el.height = Math.round(el.clientHeight * ratio);
      change();
    });
    const seen = new IntersectionObserver(([e]) => {
      onScreen = !!e?.isIntersecting;
      wake();
    });
    size.observe(el);
    seen.observe(el);
    document.addEventListener('visibilitychange', wake);
    still.addEventListener('change', wake);
    el.addEventListener('change', change);
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(timer);
      size.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', wake);
      still.removeEventListener('change', wake);
      el.removeEventListener('change', change);
    };
  }, [frame]);

  return <div className={className} aria-hidden="true"><canvas ref={canvas} /></div>;
}
