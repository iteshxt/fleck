import type { LogoFound } from "./detect.ts";
import { copyPlane, type Plane } from "./plane.ts";
import { halve, renderShape, stackAlpha, type Rect, type YuvFrame } from "./mask.ts";
import { EdgeShrink, trimAlpha } from "./edge.ts";
import { Rebuild } from "./rebuild.ts";

export interface RemoverOptions {
  /**
   * Frames sampled across the whole clip, before processing (the ones used for detection; 24 is best, 12 is the minimum).
   * They let the remover adapt to what this clip's encoder did to the logo. Copied, not kept.
   */
  samples?: YuvFrame[];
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

  const read = (f: YuvFrame, i: number, out: Float32Array) => {
    const q = planes[i]!;
    copyPlane(i === 0 ? f.y : i === 1 ? f.u : f.v, i === 0 ? f.strideY : i === 1 ? f.strideU : f.strideV, x / q.div, y / q.div, q.w, q.h, out);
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
  const sampled = (i: number) =>
    (options.samples ?? []).filter((f) => f.width === width && f.height === height).map((f) => {
      const v = new Float32Array(planes[i]!.data.length);
      read(f, i, v);
      return v;
    });

  if (rebuilding) {
    const rb = new Rebuild(planes, p.size);
    rb.learn(sampled(0));
    return {
      area,
      rebuilding,
      reset: () => rb.reset(),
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

