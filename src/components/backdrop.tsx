'use client';

import { useEffect, useRef } from 'react';
import { makeDots, specks } from '@/lib/mark';

const DOTS = makeDots(120);
const MARGIN = 0.18; // room around the disc for bubbles that drift out
const LOOP = 14_000; // one slow breath: the bubbles float out and gather again

interface Props {
  /** Where the solid part ends, 0..1. */
  progress: number;
  /** Files are being dragged over the page. */
  scattered: boolean;
  className?: string;
}

/** The oversized logo behind the first screen. Its bubbles never quite sit still. */
export function Backdrop({ progress, scattered, className }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef({ progress, scattered });

  useEffect(() => {
    target.current = { progress, scattered };
    canvas.current?.dispatchEvent(new Event('change'));
  }, [progress, scattered]);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let p = target.current.progress;
    let push = 0;
    let frame = 0;
    let drawn = 0;
    let onScreen = true;
    let shade = '';
    let speck = '';

    const readColours = () => {
      const style = getComputedStyle(el);
      shade = style.color;
      speck = style.borderTopColor;
    };
    const draw = (now: number) => {
      const side = el.width;
      const unit = (side / (1 + 2 * MARGIN)) / 100;
      ctx.setTransform(unit, 0, 0, unit, side * (MARGIN / (1 + 2 * MARGIN)), side * (MARGIN / (1 + 2 * MARGIN)));
      ctx.clearRect(-50, -50, 200, 200);
      const seam = p * 100;
      if (seam > 0.5) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-50, -50, 50 + (seam > 99.5 ? 150 : seam), 200);
        ctx.clip();
        ctx.beginPath();
        ctx.arc(50, 50, 48, 0, 7);
        ctx.fillStyle = shade;
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = speck;
      const breath = still.matches ? 0 : 0.5 - 0.5 * Math.cos((now / LOOP) * 2 * Math.PI);
      specks(DOTS, p, push + breath * 0.42 * (1 - push)).forEach((d, i) => {
        if (d.r < 0.05) return;
        const { seed } = DOTS[i]!;
        const t = still.matches ? 0 : now / 1000;
        // Every bubble floats on its own small path, at its own pace
        const x = d.x + Math.sin(t * (0.35 + seed * 0.4) + seed * 40) * 1.1;
        const y = d.y + Math.cos(t * (0.3 + seed * 0.45) + seed * 70) * 1.5;
        ctx.beginPath();
        ctx.arc(x, y, d.r * (1 + 0.07 * Math.sin(t * 0.9 + seed * 30)), 0, 7);
        ctx.fill();
      });
    };
    const step = (now: number) => {
      const to = target.current;
      p += (to.progress - p) * 0.06;
      push += ((to.scattered ? 1 : 0) - push) * 0.08;
      // Floating is slow enough for 30 frames a second; real changes get every frame
      const moving = Math.abs(to.progress - p) > 0.001 || Math.abs((to.scattered ? 1 : 0) - push) > 0.004;
      if (moving || now - drawn > 30) {
        draw(now);
        drawn = now;
      }
      frame = onScreen && !document.hidden ? requestAnimationFrame(step) : 0;
    };
    const wake = () => {
      if (still.matches) {
        p = target.current.progress;
        push = 0;
        draw(0);
      } else if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(step);
    };
    const recolour = () => {
      readColours();
      wake();
    };

    readColours();
    const size = new ResizeObserver(() => {
      // Soft shapes: more pixels than this would only cost power
      el.width = el.height = Math.min(1600, Math.round(el.clientWidth));
      draw(performance.now());
      wake();
    });
    const seen = new IntersectionObserver(([e]) => {
      onScreen = !!e?.isIntersecting;
      wake();
    });
    const theme = new MutationObserver(recolour);
    const scheme = matchMedia('(prefers-color-scheme: dark)');
    size.observe(el);
    seen.observe(el);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    scheme.addEventListener('change', recolour);
    still.addEventListener('change', wake);
    document.addEventListener('visibilitychange', wake);
    el.addEventListener('change', wake);
    el.dataset.ready = 'true';
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
      theme.disconnect();
      scheme.removeEventListener('change', recolour);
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
