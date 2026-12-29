'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Behind, Cut } from '@/lib/cutout';
import styles from './canvas.module.css';

export interface Stroke { keep: boolean; radius: number; points: [number, number][] }

const LONGEST = 1500;

/** Draws strokes into the mask: keeping adds, erasing takes away. */
export function drawStrokes(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, strokes: readonly Stroke[], k: number): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    ctx.globalCompositeOperation = s.keep ? 'source-over' : 'destination-out';
    ctx.lineWidth = s.radius * 2 * k;
    // A soft edge, where the browser can draw one
    ctx.filter = `blur(${Math.max(0.5, s.radius * k * 0.12)}px)`;
    ctx.beginPath();
    s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x * k, y * k) : ctx.moveTo(x * k, y * k)));
    if (s.points.length === 1) ctx.lineTo(s.points[0]![0] * k + 0.01, s.points[0]![1] * k);
    ctx.stroke();
  }
  ctx.filter = 'none';
  ctx.globalCompositeOperation = 'source-over';
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export function drawBehind(ctx: Ctx, behind: Behind, w: number, h: number): void {
  if (behind.kind === 'colour') {
    ctx.fillStyle = behind.colour;
    ctx.fillRect(0, 0, w, h);
  }
  if (behind.kind === 'picture') {
    const p = behind.picture;
    const k = Math.max(w / p.width, h / p.height);
    ctx.drawImage(p, (w - p.width * k) / 2, (h - p.height * k) / 2, p.width * k, p.height * k);
  }
}

/** The finished picture at its full size, as a file. */
export async function save(cut: Cut, strokes: readonly Stroke[], behind: Behind): Promise<Blob> {
  const { width, height } = cut.colours;
  const make = () => new OffscreenCanvas(width, height).getContext('2d')!;
  const mask = make();
  mask.drawImage(cut.mask, 0, 0);
  drawStrokes(mask, strokes, 1);
  const top = make();
  top.drawImage(cut.colours, 0, 0);
  top.globalCompositeOperation = 'destination-in';
  top.drawImage(mask.canvas, 0, 0);
  if (behind.kind === 'clear') return top.canvas.convertToBlob({ type: 'image/png' });
  const page = make();
  drawBehind(page, behind, width, height);
  page.drawImage(top.canvas, 0, 0);
  return page.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.93 });
}

interface Props {
  cut: Cut;
  strokes: readonly Stroke[];
  behind: Behind;
  /** Null when not fixing by hand */
  brush: { keep: boolean; size: number } | null;
  onStroke: (s: Stroke) => void;
  /** Null when no colour is being picked */
  onPick: ((colour: readonly [number, number, number]) => void) | null;
  label: string;
}

/** The cut-out as it will be saved, and the place to paint on it. */
export function CutCanvas({ cut, strokes, behind, brush, onStroke, onPick, label }: Props) {
  const view = useRef<HTMLCanvasElement>(null);
  const parts = useRef<{ base: CanvasRenderingContext2D; mask: CanvasRenderingContext2D; top: CanvasRenderingContext2D } | null>(null);
  /** What the base already holds, so that only new strokes are drawn */
  const held = useRef<{ cut: Cut | null; strokes: readonly Stroke[] }>({ cut: null, strokes: [] });
  const stroke = useRef<Stroke | null>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const k = Math.min(1, LONGEST / Math.max(cut.colours.width, cut.colours.height));
  const [w, h] = [Math.max(1, Math.round(cut.colours.width * k)), Math.max(1, Math.round(cut.colours.height * k))];

  const draw = () => {
    const ctx = view.current?.getContext('2d');
    if (!ctx) return;
    parts.current ??= { base: document.createElement('canvas').getContext('2d')!, mask: document.createElement('canvas').getContext('2d')!, top: document.createElement('canvas').getContext('2d')! };
    const { base, mask, top } = parts.current;
    const had = held.current;
    const more = had.cut === cut && base.canvas.width === w && base.canvas.height === h && had.strokes.length <= strokes.length && had.strokes.every((s, i) => s === strokes[i]);
    for (const c of [base, mask, top]) if (c.canvas.width !== w || c.canvas.height !== h) Object.assign(c.canvas, { width: w, height: h });
    if (!more) {
      base.clearRect(0, 0, w, h);
      base.drawImage(cut.mask, 0, 0, w, h);
    }
    drawStrokes(base, more ? strokes.slice(had.strokes.length) : strokes, k);
    held.current = { cut, strokes };
    mask.clearRect(0, 0, w, h);
    mask.drawImage(base.canvas, 0, 0);
    if (stroke.current) drawStrokes(mask, [stroke.current], k);
    top.globalCompositeOperation = 'source-over';
    top.clearRect(0, 0, w, h);
    top.drawImage(cut.colours, 0, 0, w, h);
    top.globalCompositeOperation = 'destination-in';
    top.drawImage(mask.canvas, 0, 0);
    ctx.clearRect(0, 0, w, h);
    drawBehind(ctx, behind, w, h);
    if (brush) {
      // What is gone stays faintly in sight, so it can be found again
      ctx.globalAlpha = 0.24;
      ctx.drawImage(cut.colours, 0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(top.canvas, 0, 0);
  };
  useEffect(draw);

  const place = (e: PointerEvent) => {
    const r = view.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * cut.colours.width, y: ((e.clientY - r.top) / r.height) * cut.colours.height, scale: r.width / cut.colours.width, left: e.clientX - r.left, top: e.clientY - r.top };
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button) return;
    const p = place(e);
    if (onPick) {
      const one = document.createElement('canvas').getContext('2d')!;
      Object.assign(one.canvas, { width: 1, height: 1 });
      // The mean of a small patch, so that noise doesn't decide
      one.drawImage(cut.colours, p.x - 4, p.y - 4, 9, 9, 0, 0, 1, 1);
      const [r, g, b] = one.getImageData(0, 0, 1, 1).data;
      return onPick([r!, g!, b!]);
    }
    if (!brush) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    stroke.current = { keep: brush.keep, radius: brush.size / 2 / p.scale, points: [[p.x, p.y]] };
    draw();
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!brush) return;
    const p = place(e);
    setAt({ x: p.left, y: p.top });
    stroke.current?.points.push([p.x, p.y]);
  };
  const up = () => {
    const s = stroke.current;
    stroke.current = null;
    if (s) onStroke(s);
  };

  return (
    <>
      <canvas
        ref={view} width={w} height={h} className={styles.canvas} role="img" aria-label={label} data-mode={onPick ? 'pick' : brush ? 'brush' : undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setAt(null)}
      />
      {/* The brush waits in the middle while the pointer is elsewhere, so its size can be seen while it changes */}
      {brush && <i className={styles.ring} data-keep={brush.keep} data-waiting={!at} style={{ left: at?.x ?? '50%', top: at?.y ?? '50%', width: brush.size, height: brush.size }} />}
      {brush && !strokes.length && <p className={styles.hint} role="status">{brush.keep ? 'Paint on the picture to bring parts back' : 'Paint on the picture to erase parts'}</p>}
    </>
  );
}
