import type { LogoFound } from "./detect.ts";
import { copyPlane, type Plane } from "./plane.ts";
import { halve, opacityFromStamps, renderShape, stackAlpha, type Rect, type YuvFrame } from "./mask.ts";
import { EdgeShrink, trimAlpha } from "./edge.ts";
import { Rebuild } from "./rebuild.ts";
import { cutOut, leftover, OutlineProbe, putBack, workArea, type StrengthMeter } from "./strength.ts";
import { SpeckCleaner } from "./touchup.ts";

export interface RemoverOptions {
  /**
   * Frames sampled across the whole clip, before processing (the ones used for detection; 24 is best, 12 is the minimum).
   * They let the remover adapt to what this clip's encoder did to the logo. Copied, not kept.
   */
  samples?: YuvFrame[];
  /** The samples are cut-outs that start at this pixel, instead of whole frames. */
  samplesAt?: { x: number; y: number };
  /** "reverse" does the bare formula only (for comparison). Default "auto". */
  mode?: "auto" | "reverse";
}

export interface LogoRemover {
  /** The only part of the frame that is ever written, in luma pixels, even-aligned. */
  readonly area: Rect;
  /** True when the logo is too strong to reverse and the area is rebuilt instead. */
  readonly rebuilding: boolean;
  /** Clean one frame in place. Call in display order. */
  process(frame: YuvFrame): void;
  /** Forget the previous frame. Call after a seek. Scene cuts are handled automatically. */
  reset(): void;
  /** Take over from another remover: `clean` is the last finished picture of the work area. */
  resume(clean: YuvFrame, trust: Float32Array[] | null): void;
  /** How far each rebuilt pixel can be relied on, per plane. Null when nothing was rebuilt. */
  trust(): Float32Array[] | null;
}

/** Above this many stamps (opacity 0.6) the reversed signal alone is too noisy. */
const REBUILD_FROM = 2.5;

export function createRemover(d: LogoFound, width: number, height: number, options: RemoverOptions = {}): LogoRemover {
  const p = d.placement;
  const auto = options.mode !== "reverse";
  const rebuilding = auto && d.stamps > REBUILD_FROM;
  const margin = rebuilding ? Math.round(p.size * 0.42) : 6;
  const x = Math.max(0, (Math.floor(p.x) - margin) & ~1);
  const y = Math.max(0, (Math.floor(p.y) - margin) & ~1);
  const area: Rect = {
    x,
    y,
    w: Math.min(width & ~1, (Math.ceil(p.x + p.size) + margin + 1) & ~1) - x,
    h: Math.min(height & ~1, (Math.ceil(p.y + p.size) + margin + 1) & ~1) - y,
  };
  const shape = renderShape(p, area);
  const half = halve(shape, area.w, area.h);
  const cw = area.w >> 1;
  const ch = area.h >> 1;
  const planes: Plane[] = [
    { w: area.w, h: area.h, div: 1, shape, alpha: stackAlpha(shape, d.stamps), white: d.white, data: new Float32Array(area.w * area.h) },
    { w: cw, h: ch, div: 2, shape: half, alpha: stackAlpha(half, d.stamps), white: 128, data: new Float32Array(cw * ch) },
    { w: cw, h: ch, div: 2, shape: half, alpha: stackAlpha(half, d.stamps), white: 128, data: new Float32Array(cw * ch) },
  ];

  const read = (f: YuvFrame, i: number, out: Float32Array, ox = 0, oy = 0) => {
    const q = planes[i]!;
    copyPlane(i === 0 ? f.y : i === 1 ? f.u : f.v, i === 0 ? f.strideY : i === 1 ? f.strideU : f.strideV, (x - ox) / q.div, (y - oy) / q.div, q.w, q.h, out);
  };
  const write = (f: YuvFrame, i: number, src: Float32Array) => {
    const q = planes[i]!;
    const px = i === 0 ? f.y : i === 1 ? f.u : f.v;
    const st = i === 0 ? f.strideY : i === 1 ? f.strideU : f.strideV;
    for (let b = 0; b < q.h; b++) {
      let o = (y / q.div + b) * st + x / q.div;
      for (let k = b * q.w, e = k + q.w; k < e; k++, o++) {
        const v = src[k]! + 0.5;
        px[o] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  };
  const from = options.samplesAt;
  const sampled = (i: number) =>
    (options.samples ?? []).filter((f) => from || (f.width === width && f.height === height)).map((f) => {
      const v = new Float32Array(planes[i]!.data.length);
      read(f, i, v, from?.x, from?.y);
      return v;
    });

  if (rebuilding) {
    const rb = new Rebuild(planes, p.size);
    rb.learn(sampled(0));
    return {
      area,
      rebuilding,
      reset: () => rb.reset(),
      resume(clean, trust) {
        for (let i = 0; i < 3; i++) read(clean, i, planes[i]!.data, x, y);
        rb.resume(planes.map((q) => q.data), trust);
      },
      trust: () => rb.trust(),
      process(f) {
        for (let i = 0; i < 3; i++) read(f, i, planes[i]!.data);
        rb.run();
        for (let i = 0; i < 3; i++) write(f, i, rb.result(i));
      },
    };
  }

  const shrink = auto ? planes.map((q) => new EdgeShrink(q)) : [];
  if (auto) planes.forEach((q, i) => trimAlpha(sampled(i), q));
  return {
    area,
    rebuilding,
    reset() {},
    resume() {},
    trust: () => null,
    process(f) {
      for (let i = 0; i < 3; i++) {
        const { data, alpha, white } = planes[i]!;
        read(f, i, data);
        for (let k = 0; k < data.length; k++) {
          const a = alpha[k]!;
          if (a > 0) data[k] = (data[k]! - a * white) / (1 - a);
        }
        shrink[i]?.apply(data);
        write(f, i, data);
      }
    },
  };
}


export interface FrameRemover {
  readonly area: Rect;
  /** Clean the next frame in place. Call for every frame, in display order. */
  process(frame: YuvFrame): void;
  /** Share of the frames, 0..1, in which the shape of the logo can still be made out. */
  leftover(): number;
}

/** A step this large all around the outline can be seen, in brightness levels. */
const VISIBLE = 5;

/**
 * Cleans every frame with the strength measured for it, takes a second look at the specks this leaves, and checks the
 * result. `whole` are the frames used for detection.
 */
export function createFrameRemover(found: LogoFound, width: number, height: number, meter: StrengthMeter, strengths: number[], whole: YuvFrame[]): FrameRemover {
  const d = { ...found, white: meter.white };
  const area = workArea(d.placement, width, height);
  const steady = strengths.length > 0 && strengths.every((n) => n === strengths[0]);
  const specks = new SpeckCleaner(d.placement, area);
  const probe = new OutlineProbe(d.placement, area);
  const removers = new Map<number, LogoRemover>();
  let at = 0;
  let seen = 0;
  let last: YuvFrame | null = null;
  let active: LogoRemover | null = null;

  const removerFor = (n: number): LogoRemover => {
    let r = removers.get(n);
    if (!r) {
      const own = steady ? { samples: whole } : { samples: meter.samples(strengths, n), samplesAt: area };
      r = createRemover(n === d.stamps ? d : { ...d, stamps: n, opacity: opacityFromStamps(n) }, width, height, own);
      removers.set(n, r);
    }
    return r;
  };

  return {
    area,
    process(f) {
      const n = strengths[at++] ?? 0;
      if (n === 0) {
        active = null;
        if (!steady) last = cutOut(f, area);
        return;
      }
      const r = removerFor(n);
      // The strength changed: carry on from the picture that was just restored
      if (r !== active && last) r.resume(last, active?.trust() ?? null);
      r.process(f);
      active = r;
      const cut = cutOut(f, area);
      if (!r.rebuilding) {
        specks.apply(cut);
        putBack(f, area, cut);
      }
      if (leftover(probe, cut.y) > VISIBLE) seen++;
      last = cut;
    },
    leftover: () => (at ? seen / at : 0),
  };
}
