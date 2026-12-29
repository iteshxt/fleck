'use client';

import { useEffect, useRef } from 'react';

const GAP = 27;
const LARGEST = 9;

interface Props {
  /** How much of the field is wiped clean, 0..1 */
  progress: number;
  /** Files are being dragged over the page */
  stirred: boolean;
  className?: string;
}

/**
 * The dots of a printed picture, seen close up: calm in the middle, larger towards the edges. Cleaning wipes them away
 * from left to right, as far as the work really is.
 */
export function DotField({ progress, stirred, className }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef({ progress, stirred });

  useEffect(() => {
    target.current = { progress, stirred };
    canvas.current?.dispatchEvent(new Event('change'));
  }, [progress, stirred]);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let p = target.current.progress;
    let stir = 0;
    let frame = 0;
    let drawn = 0;
    let onScreen = true;
    let ratio = 1;
    let plain = '';
    let warm = '';

    const readColours = () => {
      const style = getComputedStyle(el);
      plain = style.color;
      warm = style.borderTopColor;
    };
    const draw = (now: number) => {
      const w = el.width / ratio;
      const h = el.height / ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const t = still.matches ? 0 : now / 1000;
      const dots = [new Path2D(), new Path2D()] as const;
      // The wipe starts left of the page and ends right of it
      const band = Math.max(120, w * 0.16);
      const seam = p * (w + band * 2) - band;
      const wiping = p > 0.002 && p < 0.998;
      for (let row = 0; row * GAP * 0.866 < h + GAP; row++) {
        const y = row * GAP * 0.866;
        const low = Math.min(1, Math.max(0, (h - y) / (h * 0.22)));
        for (let col = 0; col * GAP < w + GAP; col++) {
          const x = (col + (row % 2) / 2) * GAP;
          const away = Math.hypot((x - w / 2) / (w * 0.58), (y - h * 0.5) / (h * 0.74));
          const edge = Math.min(1, Math.max(0, (away - 0.36) / 0.62));
          const wave = Math.sin(x * 0.0062 + y * 0.0046 - t * 0.42) + Math.sin(y * 0.0083 - x * 0.0031 + t * 0.29);
          let r = LARGEST * edge * edge * (0.74 + wave * 0.19 + stir * 0.4) * low;
          const ahead = (x - seam) / band;
          let near = 0;
          if (p > 0.002) {
            if (ahead < 0) r *= Math.max(0, 1 + ahead * 2.4);
            near = wiping ? Math.max(0, 1 - Math.abs(ahead)) : 0;
            r += near * 2.6 * low;
          }
          if (r < 0.45) continue;
          const path = dots[near > 0.25 ? 1 : 0];
          path.moveTo(x + r, y);
          path.arc(x, y, r, 0, 7);
        }
      }
      ctx.fillStyle = plain;
      ctx.fill(dots[0]);
      ctx.fillStyle = warm;
      ctx.fill(dots[1]);
    };
    const step = (now: number) => {
      const to = target.current;
      p += (to.progress - p) * 0.06;
      stir += ((to.stirred ? 1 : 0) - stir) * 0.1;
      const moving = Math.abs(to.progress - p) > 0.001 || Math.abs((to.stirred ? 1 : 0) - stir) > 0.004;
      if (moving || now - drawn > 32) {
        draw(now);
        drawn = now;
      }
      frame = onScreen && !document.hidden ? requestAnimationFrame(step) : 0;
    };
    const wake = () => {
      if (still.matches) {
        p = target.current.progress;
        stir = 0;
        draw(0);
      } else if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(step);
    };
    const recolour = () => {
      readColours();
      wake();
    };

    readColours();
    const size = new ResizeObserver(() => {
      ratio = Math.min(1.5, devicePixelRatio || 1);
      el.width = Math.round(el.clientWidth * ratio);
      el.height = Math.round(el.clientHeight * ratio);
      draw(performance.now());
      wake();
    });
    const seen = new IntersectionObserver(([e]) => {
      onScreen = !!e?.isIntersecting;
      wake();
    });
    const theme = new MutationObserver(recolour);
    size.observe(el);
    seen.observe(el);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    still.addEventListener('change', wake);
    document.addEventListener('visibilitychange', wake);
    el.addEventListener('change', wake);
    el.dataset.ready = 'true';
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
      theme.disconnect();
      still.removeEventListener('change', wake);
      document.removeEventListener('visibilitychange', wake);
      el.removeEventListener('change', wake);
    };
  }, []);

  return (
    <div className={className} aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
