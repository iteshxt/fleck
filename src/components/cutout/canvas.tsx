'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointer } from 'react';
import type { Behind, Cut } from '@/lib/cutout';
import styles from './canvas.module.css';

export interface Stroke { keep: boolean; radius: number; points: [number, number][] }

const LONGEST = 1500;
const MOST_ZOOM = 12;
/** The part of the picture in sight: how much larger than fitting, and its upper left corner in picture pixels */
interface View { zoom: number; x: number; y: number }
const WHOLE: View = { zoom: 1, x: 0, y: 0 };

/** Draws strokes into the mask: keeping adds, erasing takes away. `k` is the scale, `ox` and `oy` the corner in sight. */
export function drawStrokes(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, strokes: readonly Stroke[], k: number, ox = 0, oy = 0): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    ctx.globalCompositeOperation = s.keep ? 'source-over' : 'destination-out';
    ctx.lineWidth = s.radius * 2 * k;
    // A soft edge, where the browser can draw one
    ctx.filter = `blur(${Math.max(0.5, s.radius * k * 0.12)}px)`;
    ctx.beginPath();
    s.points.forEach(([x, y], i) => (i ? ctx.lineTo((x - ox) * k, (y - oy) * k) : ctx.moveTo((x - ox) * k, (y - oy) * k)));
    if (s.points.length === 1) ctx.lineTo((s.points[0]![0] - ox) * k + 0.01, (s.points[0]![1] - oy) * k);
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

export interface Brush { mode: 'back' | 'erase' | 'move'; size: number }

interface Props {
  cut: Cut;
  strokes: readonly Stroke[];
  behind: Behind;
  /** Null when not fixing by hand */
  brush: Brush | null;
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
  const held = useRef<{ cut: Cut | null; strokes: readonly Stroke[]; seen: View }>({ cut: null, strokes: [], seen: WHOLE });
  const stroke = useRef<Stroke | null>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [zoomed, setZoomed] = useState<View>(WHOLE);
  const [space, setSpace] = useState(false);
  const [moved, setMoved] = useState(false);
  /** Fingers or buttons that are down, for moving and pinching */
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const grab = useRef(false);
  const fixing = brush !== null;
  const seen = fixing ? zoomed : WHOLE;
  const moving = brush?.mode === 'move';
  const hand = fixing && (moving || space);
  const k = Math.min(1, LONGEST / Math.max(cut.colours.width, cut.colours.height));
  const [w, h] = [Math.max(1, Math.round(cut.colours.width * k)), Math.max(1, Math.round(cut.colours.height * k))];

  const draw = () => {
    const ctx = view.current?.getContext('2d');
    if (!ctx) return;
    parts.current ??= { base: document.createElement('canvas').getContext('2d')!, mask: document.createElement('canvas').getContext('2d')!, top: document.createElement('canvas').getContext('2d')! };
    const { base, mask, top } = parts.current;
    const had = held.current;
    const { width: pw, height: ph } = cut.colours;
    const scale = k * seen.zoom;
    /** The part in sight, drawn from the full-size original, so that closer means sharper */
    const part = (to: CanvasRenderingContext2D, from: ImageBitmap) => to.drawImage(from, seen.x, seen.y, pw / seen.zoom, ph / seen.zoom, 0, 0, w, h);
    const more = had.cut === cut && had.seen === seen && base.canvas.width === w && base.canvas.height === h && had.strokes.length <= strokes.length && had.strokes.every((s, i) => s === strokes[i]);
    for (const c of [base, mask, top]) if (c.canvas.width !== w || c.canvas.height !== h) Object.assign(c.canvas, { width: w, height: h });
    if (!more) {
      base.clearRect(0, 0, w, h);
      part(base, cut.mask);
    }
    drawStrokes(base, more ? strokes.slice(had.strokes.length) : strokes, scale, seen.x, seen.y);
    held.current = { cut, strokes, seen };
    mask.clearRect(0, 0, w, h);
    mask.drawImage(base.canvas, 0, 0);
    if (stroke.current) drawStrokes(mask, [stroke.current], scale, seen.x, seen.y);
    top.globalCompositeOperation = 'source-over';
    top.clearRect(0, 0, w, h);
    part(top, cut.colours);
    top.globalCompositeOperation = 'destination-in';
    top.drawImage(mask.canvas, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.setTransform(seen.zoom, 0, 0, seen.zoom, -seen.x * scale, -seen.y * scale);
    drawBehind(ctx, behind, w, h);
    ctx.restore();
    if (brush) {
      // What is gone stays faintly in sight, so it can be found again
      ctx.globalAlpha = 0.24;
      part(ctx, cut.colours);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(top.canvas, 0, 0);
  };
  useEffect(draw);

  /** Multiplies the zoom and keeps the picture under one point of the frame, given in parts of it. Always starts from the
   *  newest zoom, because fingers and wheels are faster than the page draws. */
  const zoomBy = (times: number, u = 0.5, v = 0.5, dx = 0, dy = 0) => setZoomed((old) => {
    const zoom = Math.max(1, Math.min(MOST_ZOOM, old.zoom * times));
    const { width: pw, height: ph } = cut.colours;
    const keep = (at: number, length: number, part: number, shift: number) => Math.max(0, Math.min(length - length / zoom, at + (length / old.zoom) * part - (length / zoom) * (part + shift)));
    return { zoom, x: keep(old.x, pw, u, dx), y: keep(old.y, ph, v, dy) };
  });
  const latest = useRef(zoomBy);
  useEffect(() => {
    latest.current = zoomBy;
  });
  // The next visit starts with the whole picture again
  useEffect(() => {
    if (!fixing) return;
    const el = view.current!;
    // Listened to by hand, because the page must not scroll at the same time
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const lines = e.deltaMode ? 30 : 1;
      latest.current(Math.exp(-Math.max(-90, Math.min(90, e.deltaY * lines)) * (e.ctrlKey ? 0.012 : 0.0035)), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    };
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ' && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        setSpace(true);
      } else if (e.key === '+' || e.key === '=') latest.current(1.5);
      else if (e.key === '-') latest.current(1 / 1.5);
      else if (e.key === '0') setZoomed(WHOLE);
    };
    const up = (e: KeyboardEvent) => e.key === ' ' && setSpace(false);
    el.addEventListener('wheel', wheel, { passive: false });
    addEventListener('keydown', key);
    addEventListener('keyup', up);
    return () => {
      el.removeEventListener('wheel', wheel);
      removeEventListener('keydown', key);
      removeEventListener('keyup', up);
      setZoomed(WHOLE);
      setSpace(false);
      setMoved(false);
    };
  }, [fixing]);

  // At its full size there is nothing to move, so the hand brings the picture closer first
  useEffect(() => {
    if (moving) setZoomed((old) => (old.zoom > 1 ? old : { zoom: 2, x: cut.colours.width / 4, y: cut.colours.height / 4 }));
  }, [moving, cut]);

  const place = (e: ReactPointer) => {
    const r = view.current!.getBoundingClientRect();
    const [left, top] = [e.clientX - r.left, e.clientY - r.top];
    const scale = (r.width / cut.colours.width) * seen.zoom;
    return { x: seen.x + left / scale, y: seen.y + top / scale, scale, left, top };
  };
  const down = (e: ReactPointer<HTMLCanvasElement>) => {
    const p = place(e);
    if (onPick) {
      if (e.button) return;
      const one = document.createElement('canvas').getContext('2d')!;
      Object.assign(one.canvas, { width: 1, height: 1 });
      // The mean of a small patch, so that noise doesn't decide
      one.drawImage(cut.colours, p.x - 4, p.y - 4, 9, 9, 0, 0, 1, 1);
      const [r, g, b] = one.getImageData(0, 0, 1, 1).data;
      return onPick([r!, g!, b!]);
    }
    if (!brush || e.button > 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // A second finger, the middle button or the hand moves the picture. What the first finger began is dropped
    if (touches.current.size > 1 || e.button === 1 || hand) {
      grab.current = true;
      setMoved(true);
      stroke.current = null;
      return draw();
    }
    stroke.current = { keep: brush.mode === 'back', radius: brush.size / 2 / p.scale, points: [[p.x, p.y]] };
    draw();
  };
  const move = (e: ReactPointer<HTMLCanvasElement>) => {
    if (!brush) return;
    const p = place(e);
    setAt({ x: p.left, y: p.top });
    const all = touches.current;
    const old = all.get(e.pointerId);
    if (!grab.current || !old) return void stroke.current?.points.push([p.x, p.y]);
    const r = view.current!.getBoundingClientRect();
    const before = [...all.values()];
    all.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = [...all.values()];
    const middle = (list: { x: number; y: number }[]) => ({ x: list.reduce((n, t) => n + t.x, 0) / list.length, y: list.reduce((n, t) => n + t.y, 0) / list.length });
    const [a, b] = [middle(before), middle(after)];
    const apart = (list: { x: number; y: number }[]) => (list.length > 1 ? Math.hypot(list[0]!.x - list[1]!.x, list[0]!.y - list[1]!.y) : 1);
    zoomBy(apart(after) / Math.max(1, apart(before)), (a.x - r.left) / r.width, (a.y - r.top) / r.height, (b.x - a.x) / r.width, (b.y - a.y) / r.height);
  };
  const up = (e: ReactPointer) => {
    touches.current.delete(e.pointerId);
    // The finger that stays down after a pinch must not start to paint
    if (!touches.current.size) grab.current = false;
    const s = stroke.current;
    stroke.current = null;
    if (s) onStroke(s);
  };

  return (
    <>
      <canvas
        ref={view} width={w} height={h} className={styles.canvas} role="img" aria-label={label} data-mode={onPick ? 'pick' : hand ? 'hand' : brush ? 'brush' : undefined} data-zoomed={seen.zoom > 1}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setAt(null)}
      />
      {/* The brush waits in the middle while the pointer is elsewhere, so its size can be seen while it changes */}
      {brush && !hand && <i className={styles.ring} data-keep={brush.mode === 'back'} data-waiting={!at} style={{ left: at?.x ?? '50%', top: at?.y ?? '50%', width: brush.size, height: brush.size }} />}
      {brush && (moving ? !moved : !strokes.length) && <p className={styles.hint} role="status">{moving ? 'Drag the picture to move it.' : brush.mode === 'back' ? 'Paint on the picture to bring parts back.' : 'Paint on the picture to erase parts.'} <span className={styles.mouse}>Scroll to zoom in.</span><span className={styles.touch}>Pinch to zoom in.</span></p>}
      {brush && (
        <div className={styles.zoom} role="group" aria-label="Zoom">
          <button type="button" aria-label="Zoom out" disabled={seen.zoom <= 1} onClick={() => zoomBy(1 / 1.5)}>−</button>
          <button type="button" className={styles.amount} aria-label={`${Math.round(seen.zoom * 100)}%, show it all`} onClick={() => setZoomed(WHOLE)}>{Math.round(seen.zoom * 100)}%</button>
          <button type="button" aria-label="Zoom in" disabled={seen.zoom >= MOST_ZOOM} onClick={() => zoomBy(1.5)}>+</button>
        </div>
      )}
    </>
  );
}
