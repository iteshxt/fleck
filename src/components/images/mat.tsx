'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { Item } from '@/lib/bench';
import { LONGEST, rulerStep, type Size } from '@/lib/fit';
import { Mark } from '../mark';
import styles from './mat.module.css';

const LOUPE = 190;
const ANGLE = 340;
const useBrowserLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

interface Place { left: number; top: number; width: number; height: number; full: Size; /** Where the page starts, seen from the picture's area */ from: { x: number; y: number }; /** Height of the first screen */ screen: number }

/** Everything printed on the mat, which is as large as the page: a frame, a grid in two weights, angle lines, the
 * numbers, and a mark on each ruler where the picture ends. Zero is the picture's upper left corner, and one unit is one pixel of the picture. */
function Print({ place, scale, extent, target }: { place: Place; scale: number; extent: Size; target: Size }) {
  const step = rulerStep(scale, 58);
  const { left, top, full, from } = place;
  const wide = full.width > 860;
  const inset = wide ? 22 : 8;
  const right = full.width - inset;
  const bottom = full.height - inset;
  const lines = (from: number, length: number, every: number, across: boolean) => {
    let d = '';
    for (let k = Math.ceil((inset + 1 - from) / every); from + k * every < length - inset; k++) {
      const at = Math.round(from + k * every) + 0.5;
      d += across ? `M${at} ${inset}V${bottom}` : `M${inset} ${at}H${right}`;
    }
    return d;
  };
  /** Short marks along the frame, longer at every numbered line. */
  const edge = (start: number, length: number, across: boolean) => {
    const every = (step * scale) / 5;
    let d = '';
    for (let k = Math.ceil((inset + 14 - start) / every); start + k * every < length - inset - 14; k++) {
      const at = Math.round(start + k * every) + 0.5;
      const long = k % 5 ? 5 : 11;
      d += across ? `M${at} ${inset}v${long}M${at} ${bottom}v${-long}` : `M${inset} ${at}h${long}M${right} ${at}h${-long}`;
    }
    return d;
  };
  /** The angles a real mat has for cutting at a slant. They start in the lower corners of the first screen
   *  and end before they reach the words. */
  const base = place.screen - inset;
  const angles = [45, 60].map((a) => ({ a, run: ANGLE * Math.cos((a * Math.PI) / 180), rise: ANGLE * Math.sin((a * Math.PI) / 180) }));
  const numbers = (most: number) => Array.from({ length: Math.floor(most / step) + 1 }, (_, i) => i * step);
  const ticks = (most: number, across: boolean) => {
    let d = '';
    for (let k = 0; k * step <= most; k++) {
      const at = Math.round((across ? left : top) + k * step * scale) + 0.5;
      d += across ? `M${at} ${top - 8}v-7` : `M${left - 8} ${at}h-7`;
    }
    return d;
  };
  return (
    <svg className={styles.print} style={{ left: -from.x, top: -from.y }} width={full.width} height={full.height} aria-hidden="true">
      <path className={styles.fine} d={lines(left, full.width, (step * scale) / 5, true) + lines(top, full.height, (step * scale) / 5, false)} />
      <path className={styles.grid} d={lines(left, full.width, step * scale, true) + lines(top, full.height, step * scale, false)} />
      {wide && angles.map(({ a, run, rise }) => <path key={a} className={styles.angle} d={`M${inset} ${base}l${run} ${-rise}M${right} ${base}l${-run} ${-rise}`} />)}
      {wide && angles.map(({ a }) => {
        const far = a === 45 ? 118 : 150;
        const x = far * Math.cos((a * Math.PI) / 180);
        const y = base - far * Math.sin((a * Math.PI) / 180);
        return [<text key={`l${a}`} className={styles.degrees} x={inset + x + 9} y={y + 8}>{a}°</text>, <text key={`r${a}`} className={styles.degrees} x={right - x - 9} y={y + 8} textAnchor="end">{a}°</text>];
      })}
      <path className={styles.edge} d={edge(left, full.width, true) + edge(top, full.height, false)} />
      <rect className={styles.frame} x={inset} y={inset} width={Math.max(0, full.width - inset * 2)} height={Math.max(0, full.height - inset * 2)} rx={16} />
      <path className={styles.ticks} d={ticks(extent.width, true) + ticks(extent.height, false)} />
      {numbers(extent.width).map((n) => <text key={`x${n}`} x={left + n * scale} y={top - 23} textAnchor="middle">{n}</text>)}
      {numbers(extent.height).map((n) => n > 0 && <text key={`y${n}`} x={left - 22} y={top + n * scale + 5} textAnchor="end">{n}</text>)}
      <path className={styles.ends} d={`M${left + target.width * scale} ${top - 7}v-9M${left - 7} ${top + target.height * scale}h-9`} />
    </svg>
  );
}

interface Props {
  item: Item;
  /** Size to show the picture at */
  target: Size;
  free: boolean;
  background: string | null;
  busy: boolean;
  /** How many times its own size the picture may get */
  most: number;
  onResize: (size: Size) => void;
}

/** How fast the picture grows once the corner is pulled past the edge of the mat. */
const STRETCH = 2.2;

/** The picture on the mat, as large as it will be, with its lower right corner to pull at. */
export function Mat({ item, target, free, background, busy, most, onResize }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Place | null>(null);
  const [pull, setPull] = useState<{ x: number; y: number; scale: number; extent: Size } | null>(null);
  const [loupe, setLoupe] = useState<{ x: number; y: number } | null>(null);
  const own = item.own;

  const measure = useCallback(() => {
    const el = stage.current;
    const page = el?.closest('main');
    if (!el || !page) return;
    const a = el.getBoundingClientRect();
    const p = page.getBoundingClientRect();
    const m = el.parentElement!.getBoundingClientRect();
    setBox({ left: a.left - p.left, top: a.top - p.top, width: a.width, height: a.height, full: { width: page.clientWidth, height: page.clientHeight }, from: { x: m.left - p.left, y: m.top - p.top }, screen: el.closest('section')!.clientHeight });
  }, []);
  useBrowserLayout(() => {
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(stage.current!);
    watch.observe(stage.current!.closest('main')!);
    return () => watch.disconnect();
  }, [measure]);

  // While the corner is pulled the mat keeps its scale, otherwise the corner would run from the pointer. Only a picture
  // that outgrows the mat makes it zoom out, and then the numbers on the rulers change instead.
  const room = pull?.extent ?? own;
  const extent = room && { width: Math.max(room.width, target.width), height: Math.max(room.height, target.height) };
  const fits = box && extent ? Math.min(box.width / extent.width, box.height / extent.height, 3) : 1;
  const scale = pull ? Math.min(pull.scale, fits) : fits;
  const place = box && box.width > 0 && box.height > 0 && extent && { ...box, left: Math.round(box.left + (box.width - extent.width * scale) / 2), top: Math.round(box.top + (box.height - extent.height * scale) / 2) };

  const grow = (side: number, edge: number) => (side <= edge ? side : edge * Math.exp((side / edge - 1) * STRETCH));
  /** Keeps a wish within what the device can make, without changing its shape. */
  const resize = (width: number, height: number) => {
    if (!own) return;
    const over = Math.max(1, Math.sqrt((width * height) / (own.width * own.height)) / most, width / LONGEST, height / LONGEST);
    onResize({ width: Math.round(Math.max(16, width / over)), height: Math.round(Math.max(16, height / over)) });
  };
  const start = (e: PointerEvent<HTMLButtonElement>) => {
    if (!extent || e.button) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ focusVisible: false } as FocusOptions);
    setLoupe(null);
    setPull({ x: e.clientX - target.width * scale, y: e.clientY - target.height * scale, scale, extent });
  };
  const move = (e: PointerEvent) => {
    if (!pull) return;
    let width = (e.clientX - pull.x) / pull.scale;
    let height = (e.clientY - pull.y) / pull.scale;
    if (!free) {
      // Follow the diagonal, so moving either way changes the size
      const slope = target.height / target.width;
      width = (width + height * slope) / (1 + slope * slope);
      width = grow(width, Math.min(pull.extent.width, pull.extent.height / slope));
      height = width * slope;
    } else {
      width = grow(width, pull.extent.width);
      height = grow(height, pull.extent.height);
    }
    resize(width, height);
  };
  const keys = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (!by || !own) return;
    e.preventDefault();
    const k = Math.max(1, Math.round(own.width / 100)) * by;
    const width = Math.max(16, target.width + k);
    resize(width, free ? target.height : (width * target.height) / target.width);
  };
  const look = (e: PointerEvent<HTMLDivElement>) => {
    if (pull || !item.result) return;
    const r = e.currentTarget.getBoundingClientRect();
    setLoupe({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };

  const times = own ? target.width / own.width : 1;
  const larger = own !== null && (target.width > own.width || target.height > own.height);
  const shown = { width: target.width * scale, height: target.height * scale };
  // One picture pixel per screen pixel, or larger when the picture on the mat is already that size
  const real = item.result ? Math.max(1, scale * 2) : 1;
  return (
    <div className={styles.mat}>
      {place && extent && own && <Print place={place} scale={scale} extent={extent} target={target} />}
      <div ref={stage} className={styles.stage}>
        {place && box && own && (
          <div
            className={styles.sheet}
            data-pulled={pull !== null}
            data-busy={busy}
            style={{ left: place.left - box.left, top: place.top - box.top, width: shown.width, height: shown.height, background: background ?? undefined } as CSSProperties}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.preview} alt={`${item.file.name} at ${target.width} by ${target.height} pixels`} draggable={false} />
            <div className={styles.look} onPointerMove={look} onPointerDown={look} onPointerLeave={() => setLoupe(null)} onPointerCancel={() => setLoupe(null)} />
            {/* The original's size, to compare with: around a smaller picture, or drawn on a larger one */}
            <span className={styles.original} data-inside={larger} style={{ width: own.width * scale, height: own.height * scale }} aria-hidden="true">{larger && times > 1.15 && 'Original size'}</span>
            <button
              type="button" role="slider" className={styles.corner}
              aria-label="Size of the picture" aria-valuemin={16} aria-valuemax={Math.round(own.width * most)} aria-valuenow={target.width} aria-valuetext={`${target.width} by ${target.height} pixels`}
              onPointerDown={start} onPointerMove={move} onPointerUp={() => setPull(null)} onPointerCancel={() => setPull(null)} onLostPointerCapture={() => setPull(null)} onKeyDown={keys}
            >
              <Mark dots={22} />
            </button>
            {/* Only while the size is being changed; at rest the sentence says it */}
            <span className={styles.size} aria-hidden="true">{target.width} × {target.height}{times > 1.005 && !free && `, ${times.toFixed(times < 10 ? 1 : 0).replace('.0', '')}×`}</span>
            {loupe && item.result && (
              <div
                className={styles.loupe} aria-hidden="true"
                style={{
                  left: loupe.x * shown.width, top: loupe.y * shown.height, width: LOUPE, height: LOUPE,
                  backgroundImage: `url(${item.preview})`,
                  backgroundSize: `${item.result.width * real}px ${item.result.height * real}px`,
                  backgroundPosition: `${LOUPE / 2 - loupe.x * item.result.width * real}px ${LOUPE / 2 - loupe.y * item.result.height * real}px`,
                }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
