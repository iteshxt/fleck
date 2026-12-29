'use client';

import { useEffect, useRef, type RefObject } from 'react';

/** Sides of the squares, from far away to close by. Each splits into four of the next. */
const SIDES = [96, 48, 24, 12];
/** How far from the picture each kind reaches, in pixels */
const REACH = [Infinity, 330, 165, 60];

/** The same number for the same square, every time. */
const chance = (x: number, y: number, n: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

interface Props {
  /** The element the squares get finer towards */
  frame: RefObject<HTMLElement | null>;
  /** 0 at rest, and up to 1 while a picture gets sharper */
  progress: number;
  className?: string;
}

/** The page as coarse pixels that split into finer ones around the picture. The more of it is done, the further they reach. */
export function Pixels({ frame, progress, className }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef(progress);
  useEffect(() => {
    live.current = progress;
  }, [progress]);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let [id, last, ratio, spread, onScreen] = [0, 0, 1, live.current, true];

    const draw = (now: number) => {
      const own = el.getBoundingClientRect();
      const box = frame.current?.getBoundingClientRect();
      if (!own.width || !box) return;
      const [left, top, right, bottom] = [box.left - own.left, box.top - own.top, box.right - own.left, box.bottom - own.top];
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, own.width, own.height);
      ctx.fillStyle = getComputedStyle(el).color;
      const t = now / 1000;
      const square = (x: number, y: number, level: number) => {
        const side = SIDES[level]!;
        if (x > own.width || y > own.height) return;
        const [cx, cy] = [x + side / 2, y + side / 2];
        // Hidden behind the picture
        if (x > left && y > top && x + side < right && y + side < bottom) return;
        const away = Math.hypot(Math.max(left - cx, 0, cx - right), Math.max(top - cy, 0, cy - bottom));
        const seed = chance(x, y, level);
        const next = REACH[level + 1];
        if (next && away < next * (1 + spread * 3.4) * (0.72 + seed * 0.6 + Math.sin(t * 0.35 + seed * 40) * 0.07)) {
          const h = side / 2;
          for (const [i, j] of [[0, 0], [h, 0], [0, h], [h, h]] as const) square(x + i, y + j, level + 1);
          return;
        }
        ctx.globalAlpha = 0.12 + 0.88 * chance(y, x, level + 5) * (0.8 + 0.2 * Math.sin(t * 0.7 + seed * 60));
        ctx.fillRect(x, y, side, side);
      };
      for (let y = 0; y < own.height; y += SIDES[0]!) for (let x = 0; x < own.width; x += SIDES[0]!) square(x, y, 0);
      ctx.globalAlpha = 1;
    };
    const step = (now: number) => {
      id = onScreen && !document.hidden && !still.matches ? requestAnimationFrame(step) : 0;
      if (now - last < 60) return;
      last = now;
      spread += (live.current - spread) * 0.08;
      draw(now);
    };
    const wake = () => {
      if (!id && onScreen && !document.hidden && !still.matches) id = requestAnimationFrame(step);
      else if (still.matches) {
        spread = live.current;
        draw(0);
      }
    };
    const size = new ResizeObserver(() => {
      ratio = Math.min(1.5, devicePixelRatio || 1);
      el.width = Math.round(el.clientWidth * ratio);
      el.height = Math.round(el.clientHeight * ratio);
      draw(last);
      wake();
    });
    const seen = new IntersectionObserver(([e]) => {
      onScreen = !!e?.isIntersecting;
      wake();
    });
    size.observe(el);
    seen.observe(el);
    if (frame.current) size.observe(frame.current);
    document.addEventListener('visibilitychange', wake);
    still.addEventListener('change', wake);
    return () => {
      cancelAnimationFrame(id);
      size.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', wake);
      still.removeEventListener('change', wake);
    };
  }, [frame]);

  return <div className={className} aria-hidden="true"><canvas ref={canvas} /></div>;
}
