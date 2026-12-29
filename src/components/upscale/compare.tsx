'use client';

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { PREVIEWS } from '@/lib/previews';
import { SoftImage } from '../soft-image';
import styles from './compare.module.css';

/** The line between before and after. It can be pulled, or moved with the arrow keys. */
export function Line({ at, onMove }: { at: number; onMove: (at: number) => void }) {
  const pull = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.parentElement!.getBoundingClientRect();
    onMove(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)));
  };
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -0.05, ArrowDown: -0.05, ArrowRight: 0.05, ArrowUp: 0.05 }[e.key];
    if (e.key === 'Home') onMove(0);
    else if (e.key === 'End') onMove(1);
    else if (step) onMove(Math.max(0, Math.min(1, at + step)));
    else return;
    e.preventDefault();
  };
  return (
    <div
      className={styles.line} style={{ left: `${at * 100}%` }} role="slider" tabIndex={0} aria-label="Line between before and after" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at * 100)} aria-valuetext={`${Math.round(at * 100)}% before`}
      onKeyDown={keys}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && pull(e)}
    >
      <i><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M9 7l-5 5 5 5M15 7l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg></i>
    </div>
  );
}

interface Props {
  before: string;
  after: ImageBitmap;
  /** The size it will be saved at */
  width: number;
  height: number;
  spot: { x: number; y: number };
  label: string;
}

/** The picture before and after, on two sides of a line. Close up it can be moved about. */
export function Compare({ before, after, width, height, spot, label }: Props) {
  const view = useRef<HTMLCanvasElement>(null);
  const first = useRef<HTMLImageElement | null>(null);
  const [line, setLine] = useState(0.5);
  const [close, setClose] = useState(true);
  const [centre, setCentre] = useState(spot);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const grab = useRef<{ x: number; y: number; centre: { x: number; y: number } } | null>(null);

  // Close enough to see the new detail, but not so close that nobody knows what they are looking at
  const ratio = typeof devicePixelRatio === 'undefined' ? 1 : devicePixelRatio;
  const zoom = close && box.width ? Math.max(2, Math.min(3, width / (box.width * ratio))) : 1;
  const half = 0.5 / zoom;
  const inside = (v: number) => Math.max(half, Math.min(1 - half, v));

  const draw = () => {
    const c = view.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || !box.width) return;
    const [w, h] = [Math.round(box.width * ratio), Math.round(box.height * ratio)];
    if (c.width !== w || c.height !== h) Object.assign(c, { width: w, height: h });
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    const [x, y] = [inside(centre.x) - half, inside(centre.y) - half];
    const part = (img: CanvasImageSource, iw: number, ih: number, from: number, to: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(from * w, 0, (to - from) * w, h);
      ctx.clip();
      ctx.drawImage(img, x * iw, y * ih, iw / zoom, ih / zoom, 0, 0, w, h);
      ctx.restore();
    };
    if (first.current?.complete) part(first.current, first.current.naturalWidth, first.current.naturalHeight, 0, line);
    part(after, after.width, after.height, line, 1);
  };
  const latest = useRef(draw);
  useEffect(() => {
    latest.current = draw;
    draw();
  });
  useEffect(() => {
    const img = new Image();
    img.onload = () => latest.current();
    img.src = before;
    first.current = img;
  }, [before]);
  useLayoutEffect(() => {
    const el = view.current!;
    const measure = () => setBox({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const size = new ResizeObserver(measure);
    size.observe(el);
    return () => size.disconnect();
  }, []);

  const move = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    setCentre({ x: inside(g.centre.x - (e.clientX - g.x) / box.width / zoom), y: inside(g.centre.y - (e.clientY - g.y) / box.height / zoom) });
  };
  const keys = (e: KeyboardEvent) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!way || !close) return;
    e.preventDefault();
    setCentre({ x: inside(inside(centre.x) + (way[0]! * 0.12) / zoom), y: inside(inside(centre.y) + (way[1]! * 0.12) / zoom) });
  };

  return (
    <div className={styles.compare}>
      <canvas
        ref={view} role="img" aria-label={`${label} at ${width} by ${height}, before and after${close ? '. Arrow keys move it' : ''}`} tabIndex={close ? 0 : -1} data-close={close}
        onKeyDown={keys}
        onPointerDown={(e) => {
          if (!close || e.button) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          grab.current = { x: e.clientX, y: e.clientY, centre: { x: inside(centre.x), y: inside(centre.y) } };
        }}
        onPointerMove={move} onPointerUp={() => (grab.current = null)} onPointerCancel={() => (grab.current = null)}
      />
      <p className={styles.side} data-shown={line > 0.16} aria-hidden="true">Before</p>
      <p className={styles.side} data-shown={line < 0.84} data-after aria-hidden="true">After</p>
      <Line at={line} onMove={setLine} />
      <button type="button" className={styles.view} onClick={() => setClose(!close)}>{close ? 'Show it all' : 'Look closer'}</button>
    </div>
  );
}

/** The same for the example, which comes as two pictures. */
export function Example() {
  // Through the middle of the guinea pig's face
  const [line, setLine] = useState(0.275);
  return (
    <div className={styles.compare} style={{ '--line': `${line * 100}%` } as React.CSSProperties}>
      <SoftImage src="/guinea-pig-small.jpg" preview={PREVIEWS.guineaPig} width="1344" height="756" fetchPriority="high" alt="A guinea pig reaching out for a hand in an old painting, blurry on the left side and sharp on the right" />
      <div className={styles.top}><SoftImage src="/guinea-pig-large.webp" preview={PREVIEWS.guineaPig} width="1344" height="756" fetchPriority="high" alt="" /></div>
      <p className={styles.side} data-shown={line > 0.16} aria-hidden="true">Before</p>
      <p className={styles.side} data-shown={line < 0.84} data-after aria-hidden="true">After</p>
      <Line at={line} onMove={setLine} />
    </div>
  );
}
