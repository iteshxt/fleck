'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { Item } from '@/lib/bench';
import { detent, LONGEST, moveEdges, partFor, rulerStep, type Area, type Edge, type Format, type Size } from '@/lib/fit';
import type { Phase } from '@/lib/quiet';
import { tick } from '@/lib/tick';
import { Mark } from '../mark';
import { PREVIEWS } from '@/lib/previews';
import { SoftImage } from '../soft-image';
import { GridField } from './grid-field';
import styles from './mat.module.css';

const LOUPE = 190;
const useBrowserLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

interface Place { left: number; top: number; width: number; height: number; full: Size; /** The first screen, where the grid can move */ screen: number; /** Where the page starts, seen from the picture's area */ from: { x: number; y: number } }

/** The grid, which is as large as the page, the numbers, and a mark on each ruler where the picture ends.
 *  Zero is the picture's upper left corner, and one unit is one pixel of the picture. */
function Print({ place, scale, extent, target, phase, progress, format }: { place: Place; scale: number; extent: Size; target: Size; phase: Phase; progress: number | null; format: Format }) {
  const step = rulerStep(scale, 58);
  const { left, top, full, from, screen } = place;
  const lines = (from: number, length: number, every: number, across: boolean) => {
    let d = '';
    for (let k = Math.ceil(-from / every); from + k * every < length; k++) {
      const at = Math.round(from + k * every) + 0.5;
      if (across) d += `M${at} ${screen}V${full.height}`;
      else if (at >= screen) d += `M0 ${at}H${full.width}`;
    }
    return d;
  };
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
    <>
    <div className={styles.field} style={{ left: -from.x, top: -from.y }} aria-hidden="true">
      <GridField
        className={styles.moving} left={left} top={top} gap={step * scale} width={full.width} height={screen} phase={phase} progress={progress} format={format}
        box={{ left, top, right: left + extent.width * scale, bottom: top + extent.height * scale }}
      />
    </div>
    <svg className={styles.print} style={{ left: -from.x, top: -from.y }} width={full.width} height={full.height} aria-hidden="true">
      <path className={styles.grid} d={lines(left, full.width, step * scale, true) + lines(top, full.height, step * scale, false)} />
      <path className={styles.ticks} d={ticks(extent.width, true) + ticks(extent.height, false)} />
      {numbers(extent.width).map((n) => <text key={`x${n}`} x={left + n * scale} y={top - 23} textAnchor="middle">{n}</text>)}
      {numbers(extent.height).map((n) => n > 0 && <text key={`y${n}`} x={left - 22} y={top + n * scale + 5} textAnchor="end">{n}</text>)}
      <path className={styles.ends} d={`M${left + target.width * scale} ${top - 7}v-9M${left - 7} ${top + target.height * scale}h-9`} />
    </svg>
    </>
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
  /** For the grid behind it */
  phase: Phase;
  progress: number | null;
  format: Format;
  onResize: (size: Size) => void;
  /** Null when edges can't be pulled, because every picture of a set gets the same fixed size */
  onCrop: ((crop: Area | null, part: Area) => void) | null;
}

const EDGES: { edges: Edge[]; name?: string }[] = [
  { edges: ['left'], name: 'Left' }, { edges: ['right'], name: 'Right' }, { edges: ['top'], name: 'Top' }, { edges: ['bottom'], name: 'Bottom' },
  // The corners are for the mouse and finger only. The fourth one is for resizing
  { edges: ['left', 'top'] }, { edges: ['right', 'top'] }, { edges: ['left', 'bottom'] },
];

/** How fast the picture grows once the corner is pulled past the edge of the mat. */
const STRETCH = 2.2;
/** How many screen pixels the corner stays caught at the original size, and where it is free again. */
const HOLD = 11;
const REACH = 30;

/** The example where it will lie on the mat, for the time until the page's code is there. */
export function FirstSight() {
  return (
    <div className={styles.mat}>
      <div className={`${styles.stage} ${styles.first}`}>
        <div><SoftImage src="/train-clean.webp" preview={PREVIEWS.train} width="1344" height="756" fetchPriority="high" alt="Animals travelling on an old train, with a cat as the conductor" /></div>
      </div>
    </div>
  );
}

/** The picture on the mat, as large as it will be, with its lower right corner to pull at. */
export function Mat({ item, target, free, background, busy, most, onResize, onCrop, phase, progress, format }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Place | null>(null);
  const [pull, setPull] = useState<{ x: number; y: number; scale: number; extent: Size } | null>(null);
  const [loupe, setLoupe] = useState<{ x: number; y: number } | null>(null);
  /** Edges being pulled: the part as it was, how large one of its pixels is on screen, and the part as it is now */
  const [cut, setCut] = useState<{ x: number; y: number; edges: Edge[]; from: Area; unit: { x: number; y: number }; now: Area } | null>(null);
  const [loaded, setLoaded] = useState('');
  const picture = item.own;
  /** The size at 100%: the picture, or the part of it that is kept */
  const own: Size | null = item.crop ?? picture;

  const measure = useCallback(() => {
    const el = stage.current;
    const page = el?.closest('main');
    if (!el || !page) return;
    const a = el.getBoundingClientRect();
    const p = page.getBoundingClientRect();
    const m = el.parentElement!.getBoundingClientRect();
    setBox({ left: a.left - p.left, top: a.top - p.top, width: a.width, height: a.height, full: { width: page.clientWidth, height: page.clientHeight }, screen: el.closest('section')!.clientHeight, from: { x: m.left - p.left, y: m.top - p.top } });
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

  /** The original size holds on to the corner a little. */
  const caught = (side: number, original: number) => (pull ? detent(side, [original], HOLD / pull.scale, REACH / pull.scale) : side);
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
      if (own) width = caught(width, own.width);
      width = grow(width, Math.min(pull.extent.width, pull.extent.height / slope));
      height = width * slope;
    } else {
      if (own) [width, height] = [caught(width, own.width), caught(height, own.height)];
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
    if (pull || cut || !item.result) return;
    const r = e.currentTarget.getBoundingClientRect();
    setLoupe({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };

  const times = own ? target.width / own.width : 1;
  const part = picture && partFor(picture, item.crop, target);
  const original = pull !== null && own !== null && target.width === own.width && target.height === own.height;
  const larger = own !== null && (target.width > own.width || target.height > own.height);
  const full = { width: target.width * scale, height: target.height * scale };
  /** Screen pixels for one pixel of the original */
  const unit = cut?.unit ?? { x: part ? full.width / part.width : 1, y: part ? full.height / part.height : 1 };
  const now = cut?.now ?? part;
  const origin = cut?.from ?? part;
  const shown = now ? { width: now.width * unit.x, height: now.height * unit.y } : full;
  const moved = now && origin ? { x: (now.x - origin.x) * unit.x, y: (now.y - origin.y) * unit.y } : { x: 0, y: 0 };
  const result = cut ? { width: Math.round((cut.now.width * target.width) / cut.from.width), height: Math.round((cut.now.height * target.height) / cut.from.height) } : target;
  /** The whole original behind a window of the kept part. */
  const whole = picture && now && { left: -now.x * unit.x, top: -now.y * unit.y, width: picture.width * unit.x, height: picture.height * unit.y };

  const finish = (area: Area) => {
    if (!picture || !onCrop || !part) return;
    const all = area.width === picture.width && area.height === picture.height;
    if (area.x !== part.x || area.y !== part.y || area.width !== part.width || area.height !== part.height) onCrop(all ? null : area, part);
  };
  const grab = (e: PointerEvent<HTMLButtonElement>, edges: Edge[]) => {
    if (!part || e.button) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ focusVisible: false, preventScroll: true } as FocusOptions);
    setLoupe(null);
    // A fixed size may have cut half a pixel, so start from whole ones
    const from = { x: Math.round(part.x), y: Math.round(part.y), width: Math.round(part.width), height: Math.round(part.height) };
    setCut({ x: e.clientX, y: e.clientY, edges, from, unit, now: from });
  };
  const drag = (e: PointerEvent) => {
    if (cut && picture) setCut({ ...cut, now: moveEdges(cut.from, cut.edges, (e.clientX - cut.x) / cut.unit.x, (e.clientY - cut.y) / cut.unit.y, picture) });
  };
  const drop = () => {
    if (!cut) return;
    finish(cut.now);
    setCut(null);
  };
  const nudge = (e: KeyboardEvent, edge: Edge) => {
    const across = edge === 'left' || edge === 'right';
    const by = (across ? { ArrowRight: 1, ArrowLeft: -1 } : { ArrowDown: 1, ArrowUp: -1 })[e.key as never] as number | undefined;
    if (!by || !picture || !part) return;
    e.preventDefault();
    const step = by * Math.max(1, Math.round((across ? picture.width : picture.height) / 100)) * (e.shiftKey ? 10 : 1);
    const from = { x: Math.round(part.x), y: Math.round(part.y), width: Math.round(part.width), height: Math.round(part.height) };
    finish(moveEdges(from, [edge], step, step, picture));
  };
  // One picture pixel per screen pixel, or larger when the picture on the mat is already that size
  const real = item.result ? Math.max(1, scale * 2) : 1;
  // Felt once each time it catches, not when it is only picked up there
  const was = useRef(original);
  useEffect(() => {
    if (original && !was.current && pull) tick();
    was.current = original || pull === null;
  }, [original, pull]);

  return (
    <div className={styles.mat}>
      {place && extent && own && <Print place={place} scale={scale} extent={extent} target={target} phase={phase} progress={progress} format={format} />}
      <div ref={stage} className={styles.stage}>
        {/* What was cut off, or still can be brought back */}
        {cut && place && box && picture && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.ghost} src={item.url} alt="" draggable={false} style={{ left: place.left - box.left - cut.from.x * unit.x, top: place.top - box.top - cut.from.y * unit.y, width: picture.width * unit.x, height: picture.height * unit.y }} />
        )}
        {place && box && own && (
          <div
            className={styles.sheet}
            data-pulled={pull !== null || cut !== null}
            data-busy={busy}
            data-caught={original}
            style={{ left: place.left - box.left + moved.x, top: place.top - box.top + moved.y, width: shown.width, height: shown.height, background: background ?? undefined } as CSSProperties}
          >
            {/* The original stands in until the finished picture is there, so a change shows at once */}
            <div className={styles.window} role="img" aria-label={`${item.file.name} at ${target.width} by ${target.height} pixels`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.url} alt="" decoding="sync" draggable={false} style={{ ...whole, visibility: !cut && item.result && loaded === item.preview ? 'hidden' : undefined }} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {!cut && item.result && <img className={styles.finished} src={item.preview} alt="" draggable={false} onLoad={() => setLoaded(item.preview)} />}
            </div>
            <div className={styles.look} onPointerMove={look} onPointerDown={look} onPointerLeave={() => setLoupe(null)} onPointerCancel={() => setLoupe(null)} />
            {/* The original's size, to compare with: around a smaller picture, or drawn on a larger one */}
            {!cut && <span className={styles.original} data-inside={larger} style={{ width: own.width * scale, height: own.height * scale }} aria-hidden="true">{larger && times > 1.15 && 'Original size'}</span>}
            {onCrop && picture && now && EDGES.map(({ edges, name }) => {
              const [edge] = edges as [Edge];
              const across = edge === 'left' || edge === 'right';
              const cutOff = { left: now.x, right: picture.width - now.x - now.width, top: now.y, bottom: picture.height - now.y - now.height }[edge];
              const pulling = { onPointerDown: (e: PointerEvent<HTMLButtonElement>) => grab(e, edges), onPointerMove: drag, onPointerUp: drop, onPointerCancel: () => setCut(null), onLostPointerCapture: () => setCut(null) };
              return name ? (
                <button
                  key={name} type="button" role="slider" className={styles.edge} data-edge={edge} data-held={cut?.edges.length === 1 && cut.edges[0] === edge}
                  aria-label={`${name} edge`} aria-orientation={across ? 'horizontal' : 'vertical'} aria-valuemin={0} aria-valuemax={across ? picture.width : picture.height} aria-valuenow={Math.round(cutOff)} aria-valuetext={`${Math.round(cutOff)} pixels cut off`}
                  onKeyDown={(e) => nudge(e, edge)} {...pulling}
                />
              ) : (
                <button key={edges.join()} type="button" tabIndex={-1} aria-hidden="true" className={styles.nook} data-edge={edges.join(' ')} {...pulling} />
              );
            })}
            <button
              type="button" role="slider" className={styles.corner}
              aria-label="Size of the picture" aria-valuemin={16} aria-valuemax={Math.round(own.width * most)} aria-valuenow={target.width} aria-valuetext={`${target.width} by ${target.height} pixels`}
              onPointerDown={start} onPointerMove={move} onPointerUp={() => setPull(null)} onPointerCancel={() => setPull(null)} onLostPointerCapture={() => setPull(null)} onKeyDown={keys}
            >
              <Mark dots={22} />
            </button>
            {/* Only while the size is being changed; at rest the sentence says it */}
            <span className={styles.size} aria-hidden="true">{result.width} × {result.height}{original && ', original size'}{times > 1.005 && !free && !cut && `, ${times.toFixed(times < 10 ? 1 : 0).replace('.0', '')}×`}</span>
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
