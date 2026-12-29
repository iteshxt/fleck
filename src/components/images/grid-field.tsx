'use client';

import { useEffect, useRef } from 'react';
import type { Format } from '@/lib/fit';
import { beside, quiet, type Phase } from '@/lib/quiet';

/** Half the size of a finished shape */
const SHAPE = 4.6;

interface Props {
  /** One crossing of the grid, and how far it is to the next */
  left: number;
  top: number;
  gap: number;
  /** The picture on the mat, in the same measure */
  box: { left: number; top: number; right: number; bottom: number };
  width: number;
  height: number;
  phase: Phase;
  /** How much is done, from 0 to 1, or null when it isn't known */
  progress: number | null;
  format: Format;
  className?: string;
}

/**
 * The mat's grid. While pictures are converted every crossing lets go of its neighbours and draws in to a small shape:
 * round for JPG, square for PNG, a diamond for WebP. Around the picture the grid stays a grid.
 */
export function GridField(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
    canvas.current?.dispatchEvent(new Event('change'));
  });

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let [id, ratio, front, warm, rest, shaped] = [0, 1, 0, 0, 0, ''];

    const draw = () => {
      const { left, top, gap, box, width: w, height: h } = live.current;
      if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) Object.assign(el, { width: Math.round(w * ratio), height: Math.round(h * ratio) });
      const style = getComputedStyle(el);
      const [plain, ember] = [style.color, style.borderTopColor];
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const far = Math.max(...[[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => beside(x!, y!, box)));
      const seam = front * (far + 200) - 60;
      const first = (from: number) => from - Math.ceil(from / gap) * gap - gap;
      for (let gy = first(top); gy < h + gap; gy += gap) for (let gx = first(left); gx < w + gap; gx += gap) {
        const [x, y] = [Math.round(gx) + 0.5, Math.round(gy) + 0.5];
        // The grid goes on below, so the last rows stay part of it
        const low = Math.min(1, Math.max(0, (h - y) / (h * 0.2) - 0.25));
        const edge = Math.min(1, quiet(x, y, w, h) * 1.5) * low;
        // The shapes reach further in than their colour
        const turned = Math.min(1, quiet(x, y, w, h) * 4) * low;
        const away = beside(x, y, box);
        const t = Math.min(1, Math.max(0, (seam - away) / 150));
        const k = t * t * (3 - 2 * t) * turned;
        const near = warm * edge * Math.max(0, 1 - Math.abs(away - seam + 75) / 150);
        // Arms draw in first and get thick last, so in between it looks like a small plus
        const arm = gap / 2 + 0.5 - (gap / 2 + 0.5 - SHAPE) * k;
        const thick = 0.75 + (SHAPE - 0.75) * k ** 5;
        const round = (shaped === 'jpeg' ? SHAPE : shaped === 'png' ? 1 : 1.2) * k ** 5;
        ctx.save();
        ctx.translate(x, y);
        if (shaped === 'webp') ctx.rotate((Math.PI / 4) * k ** 3);
        const cross = () => {
          ctx.beginPath();
          ctx.roundRect(-arm, -thick, arm * 2, thick * 2, Math.min(round, thick));
          ctx.roundRect(-thick, -arm, thick * 2, arm * 2, Math.min(round, thick));
          ctx.fill();
        };
        ctx.fillStyle = plain;
        cross();
        const glow = Math.min(1, near + rest * k * (0.25 + 0.5 * edge));
        if (glow > 0.02) {
          ctx.globalAlpha = glow;
          ctx.fillStyle = ember;
          cross();
        }
        ctx.restore();
      }
    };
    const step = () => {
      const { phase, progress, format } = live.current;
      // The shape is chosen when the work begins and kept until the grid is back
      if (phase === 'working' || !shaped) shaped = format;
      const to = phase === 'waiting' ? 0 : phase === 'done' ? 1 : (progress ?? 0.5);
      const pace = still.matches ? 1 : 0.032;
      front += (to - front) * pace;
      warm += ((phase !== 'waiting' && front < 0.97 ? 1 : 0) - warm) * (still.matches ? 1 : 0.07);
      rest += ((phase === 'done' ? 1 : 0) - rest) * (still.matches ? 1 : 0.04);
      draw();
      const moving = Math.abs(to - front) > 0.002 || warm > 0.01 || Math.abs((phase === 'done' ? 1 : 0) - rest) > 0.01;
      if (!moving && phase === 'waiting') shaped = '';
      id = moving && !still.matches && !document.hidden ? requestAnimationFrame(step) : 0;
    };
    const wake = () => {
      if (!id) id = requestAnimationFrame(step);
    };
    const size = () => {
      ratio = Math.min(2, devicePixelRatio || 1);
      wake();
    };
    size();
    const theme = new MutationObserver(wake);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    addEventListener('resize', size);
    document.addEventListener('visibilitychange', wake);
    el.addEventListener('change', wake);
    return () => {
      cancelAnimationFrame(id);
      theme.disconnect();
      removeEventListener('resize', size);
      document.removeEventListener('visibilitychange', wake);
      el.removeEventListener('change', wake);
    };
  }, []);

  return <canvas ref={canvas} className={props.className} style={{ width: props.width, height: props.height }} />;
}
