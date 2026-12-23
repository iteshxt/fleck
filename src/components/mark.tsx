'use client';

import { useEffect, useMemo, useRef } from 'react';
import { makeDots, solidPath, specks } from '@/lib/mark';

interface Props {
  /** Where the seam should be, 0..1. Changes are eased. */
  progress?: number;
  /** Where the seam starts on the first render, for the gathering effect. */
  from?: number;
  /** Push the specks outwards while true. */
  scattered?: boolean;
  dots?: number;
  className?: string;
}

const round = (v: number) => Math.round(v * 100) / 100;

export function Mark({ progress = 0.5, from, scattered = false, dots: count = 64, className }: Props) {
  const dots = useMemo(() => makeDots(count), [count]);
  const svg = useRef<SVGSVGElement>(null);
  const state = useRef({ p: from ?? progress, puff: 0, frame: 0 });
  const target = useRef({ p: progress, puff: 0 });
  // First paint only; afterwards the attributes are driven directly, without rendering again
  const first = useMemo(() => ({ path: solidPath(from ?? progress), specks: specks(dots, from ?? progress) }), [dots]);

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const s = state.current;
    const path = el.firstElementChild as SVGPathElement;
    const circles = [...el.querySelectorAll('circle')];
    target.current = { p: progress, puff: scattered ? 1 : 0 };

    const draw = (t: number) => {
      path.setAttribute('d', solidPath(s.p));
      specks(dots, s.p, s.puff, t).forEach((d, i) => {
        const c = circles[i]!;
        c.setAttribute('cx', d.x.toFixed(2));
        c.setAttribute('cy', d.y.toFixed(2));
        c.setAttribute('r', Math.max(0, d.r).toFixed(2));
      });
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      s.p = progress;
      s.puff = 0;
      draw(0);
      return;
    }
    let last = performance.now();
    const step = (now: number) => {
      const { p, puff } = target.current;
      // Same speed at any refresh rate
      const k = Math.min(3, (now - last) / 16.7);
      last = now;
      s.p += (p - s.p) * (1 - 0.91 ** k);
      s.puff += (puff - s.puff) * (1 - 0.88 ** k);
      const settled = Math.abs(p - s.p) < 0.0015 && Math.abs(puff - s.puff) < 0.004;
      if (settled && !puff) {
        s.p = p;
        s.puff = 0;
        draw(0);
        return;
      }
      draw(now / 700);
      s.frame = requestAnimationFrame(step);
    };
    s.frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(s.frame);
  }, [dots, progress, scattered]);

  return (
    <svg ref={svg} viewBox="0 0 100 100" overflow="visible" aria-hidden="true" className={className}>
      <path d={first.path} fill="currentColor" />
      {first.specks.map((d, i) => (
        <circle key={i} cx={round(d.x)} cy={round(d.y)} r={round(d.r)} fill="var(--speck, var(--ember))" />
      ))}
    </svg>
  );
}
