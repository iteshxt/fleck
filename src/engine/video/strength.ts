// How strong is the logo in every single frame? Extending or joining clips stamps the logo again, so one video can go
// from an almost solid logo to a faint one. Each frame is scored against 0 to 8 stamps. A frame that cannot tell on its
// own (white logo on snow) takes the answer that fits the frames around it.
import type { LogoFound } from "./detect.ts";
import { opacityFromStamps, renderShape, stampsFromOpacity, type Placement, type Rect, type YuvFrame } from "./mask.ts";
import { dilate, touched } from "./plane.ts";

export const MOST_STAMPS = 8;
/**
 * Cost of a change of strength. Things passing behind the logo can fool a dozen frames (up to 193 points in our clips),
 * and getting in and out costs this twice. Half a second of a real change earns far more.
 */
const CHANGE = 120;
/** A different white has to explain the clip this much better. */
const WHITE_GAIN = 60;
/** Cuts kept for tuning the removers. */
const KEEP = 480;

/** The logo box with enough picture around it to judge and rebuild it. Even-aligned. */
export function workArea(p: Placement, width: number, height: number): Rect {
  const margin = Math.round(p.size * 0.42);
  const x = Math.max(0, (Math.floor(p.x) - margin) & ~1);
  const y = Math.max(0, (Math.floor(p.y) - margin) & ~1);
  return {
    x,
    y,
    w: Math.min(width & ~1, (Math.ceil(p.x + p.size) + margin + 1) & ~1) - x,
    h: Math.min(height & ~1, (Math.ceil(p.y + p.size) + margin + 1) & ~1) - y,
  };
}

/** Copy of one even-aligned rectangle, as a small frame of its own. */
export function cutOut(f: YuvFrame, r: Rect): YuvFrame {
  const cw = r.w >> 1;
  const ch = r.h >> 1;
  const plane = (src: Uint8Array, stride: number, x: number, y: number, w: number, h: number) => {
    const out = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) out.set(src.subarray((y + j) * stride + x, (y + j) * stride + x + w), j * w);
    return out;
  };
  return {
    width: r.w,
    height: r.h,
    y: plane(f.y, f.strideY, r.x, r.y, r.w, r.h),
    u: plane(f.u, f.strideU, r.x >> 1, r.y >> 1, cw, ch),
    v: plane(f.v, f.strideV, r.x >> 1, r.y >> 1, cw, ch),
    strideY: r.w,
    strideU: cw,
    strideV: cw,
  };
}

/** Write a cut-out back where it came from. */
export function putBack(f: YuvFrame, r: Rect, cut: YuvFrame): void {
  const plane = (src: Uint8Array, out: Uint8Array, stride: number, x: number, y: number, w: number, h: number) => {
    for (let j = 0; j < h; j++) out.set(src.subarray(j * w, (j + 1) * w), (y + j) * stride + x);
  };
  plane(cut.y, f.y, f.strideY, r.x, r.y, r.w, r.h);
  plane(cut.u, f.u, f.strideU, r.x >> 1, r.y >> 1, r.w >> 1, r.h >> 1);
  plane(cut.v, f.v, f.strideV, r.x >> 1, r.y >> 1, r.w >> 1, r.h >> 1);
}

const SECTORS = 16;

/** Compares the picture just inside and just outside the outline, in 16 directions. */
export class OutlineProbe {
  private inside: Int32Array[] = [];
  private near: Int32Array[] = [];
  private far: Int32Array[] = [];

  /** `r` is the rectangle whose luma pixels are passed to `read`. */
  constructor(p: Placement, r: Rect) {
    const { w, h } = r;
    const shape = renderShape(p, r);
    const k = Math.max(1, Math.round(p.size / 48));
    const on = touched(shape);
    const gap = dilate(on, w, h, 2 * k);
    const ring1 = dilate(gap, w, h, 4 * k);
    const ring2 = dilate(ring1, w, h, 5 * k);
    const cx = p.x + p.size / 2 - r.x;
    const cy = p.y + p.size / 2 - r.y;
    const groups = Array.from({ length: SECTORS }, () => ({ inside: [] as number[], near: [] as number[], far: [] as number[] }));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const g = groups[Math.min(SECTORS - 1, Math.floor(((Math.atan2(y + 0.5 - cy, x + 0.5 - cx) / Math.PI + 1) / 2) * SECTORS))]!;
        if (shape[i]! > 0.97 && Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > p.size * 0.1) g.inside.push(i);
        else if (ring1[i] && !gap[i]) g.near.push(i);
        else if (ring2[i] && !ring1[i]) g.far.push(i);
      }
    for (const g of groups) {
      if (g.inside.length < 4 || g.near.length < 4 || g.far.length < 4) continue;
      this.inside.push(Int32Array.from(g.inside));
      this.near.push(Int32Array.from(g.near));
      this.far.push(Int32Array.from(g.far));
    }
  }

  /** For every direction: mean inside, mean outside, and how far the outside varies by itself. */
  read(luma: ArrayLike<number>): Reading[] {
    const mean = (at: Int32Array) => {
      let s = 0;
      for (const i of at) s += luma[i]!;
      return s / at.length;
    };
    return this.inside.map((at, k) => {
      const outside = mean(this.near[k]!);
      let v = 0;
      for (const i of this.near[k]!) v += (luma[i]! - outside) ** 2;
      const drift = mean(this.far[k]!) - outside;
      return { inside: mean(at), outside, spread: Math.sqrt(2 + v / this.near[k]!.length / 3 + drift * drift) };
    });
  }
}

/**
 * How visible is the logo's shape in this picture? A step in brightness that is the same all around the outline is a
 * leftover, light or dark. Steps that differ from side to side are just the scene. In brightness levels, 0 when unsure.
 */
export function leftover(probe: OutlineProbe, luma: ArrayLike<number>): number {
  const steps = probe.read(luma).map((s) => (s.inside - s.outside) / Math.max(1, s.spread / 4)).sort((a, b) => a - b);
  if (!steps.length) return 0;
  const at = (q: number) => steps[Math.min(steps.length - 1, Math.floor(q * steps.length))]!;
  // Three quarters of all directions have to agree on the sign; the weakest of those is the size
  const light = at(0.25);
  const dark = -at(0.75);
  return Math.max(0, light, dark);
}

interface Reading { inside: number; outside: number; spread: number }

/** How badly an opacity explains what was seen around the outline. */
function mismatch(seen: Reading[], a: number, white: number): number {
  let s = 0;
  for (const { inside, outside, spread } of seen) {
    // What the logo would make of the picture next to it, and how sure that is
    const miss = inside - ((1 - a) * outside + a * white);
    const v = ((1 - a) * spread) ** 2 + 4;
    s += 2 * Math.log(1 + (miss * miss) / (3 * v)) + 0.5 * Math.log(v);
  }
  return s / 2; // neighbouring directions are not independent
}

/** Longest dissolve between two clips that is looked for, in frames on either side of the change. */
const DISSOLVE = 36;

export class StrengthMeter {
  readonly area: Rect;
  /** The strengths that are considered, in stamps. */
  readonly choices: number[];
  private probe: OutlineProbe;
  /** Brightness of the logo itself. Encoders shift it by a level or two, which matters a lot once it hides 90% of the picture. */
  white: number;
  private costs: Float32Array[] = [];
  private readings: Reading[][] = [];
  private cuts: { at: number; cut: YuvFrame }[] = [];
  private stride = 1;
  private total = 0;

  constructor(d: LogoFound, width: number, height: number) {
    this.area = workArea(d.placement, width, height);
    this.probe = new OutlineProbe(d.placement, this.area);
    this.white = d.white;
    this.choices = Array.from({ length: MOST_STAMPS + 1 }, (_, i) => i);
    // A logo of an unknown strength that is the same all through
    if (!Number.isInteger(d.stamps) && d.agreement >= 0.8) this.choices.push(d.stamps);
  }

  /** Call once for every frame, in display order. */
  add(frame: YuvFrame): void {
    this.addCut(cutOut(frame, this.area));
  }

  /** The same with a frame that is already cut to `area`. It is kept, so hand over a copy. */
  addCut(cut: YuvFrame): void {
    const at = this.readings.length;
    this.readings.push(this.probe.read(cut.y));
    if (at % this.stride === 0) this.cuts.push({ at, cut });
    if (this.cuts.length > KEEP) {
      this.stride *= 2;
      this.cuts = this.cuts.filter((c) => c.at % this.stride === 0);
    }
  }

  /** Stamps for every frame. Whole numbers, except while one clip dissolves into the next. */
  solve(): number[] {
    const path = this.settle();
    const changes = path.flatMap((n, t) => (t > 0 && n !== path[t - 1] ? [t] : []));
    changes.forEach((t, c) => {
      const before = opacityFromStamps(path[t - 1]!);
      const after = opacityFromStamps(path[t]!);
      const first = Math.max(changes[c - 1] ?? 0, t - DISSOLVE);
      const end = Math.min(changes[c + 1] ?? path.length, t + DISSOLVE);
      // Opacity on the way from one side to the other, 0..1, wherever that explains the frame clearly better
      const part = (f: number): number => {
        const seen = this.readings[f]!;
        let best = 0;
        let low = Infinity;
        for (let i = 0; i <= 40; i++) {
          const m = mismatch(seen, before + ((after - before) * i) / 40, this.white);
          if (m < low) { low = m; best = i / 40; }
        }
        const plain = mismatch(seen, f < t ? before : after, this.white);
        return plain - low > 3 ? best : f < t ? 0 : 1;
      };
      const w = Array.from({ length: end - first }, (_, i) => part(first + i));
      // A dissolve is an unbroken run through the change
      let a = t - first;
      let b = a;
      while (a > 0 && w[a - 1]! > 0.04) a--;
      while (b < w.length && w[b]! < 0.96) b++;
      if (b - a < 3) return;
      for (let i = a; i < b; i++) {
        const near = [w[Math.max(a, i - 1)]!, w[i]!, w[Math.min(b - 1, i + 1)]!].sort((x, y) => x - y)[1]!;
        // Steps of a twentieth, so that neighbouring frames can share a remover
        path[first + i] = Math.round(stampsFromOpacity(before + (after - before) * near) * 20) / 20;
      }
    });
    return path;
  }

  /** Strengths in whole stamps, together with the white that explains the whole clip best. */
  private settle(): number[] {
    const start = this.white;
    let best = this.steps(start);
    let low = this.total - WHITE_GAIN;
    for (let off = -1; off <= 2; off += 0.5) {
      if (!off) continue;
      const path = this.steps(start + off);
      // The further from what real files show, the better the reason has to be
      const cost = this.total + 20 * off * off;
      if (cost >= low) continue;
      low = cost;
      best = path;
      this.white = start + off;
    }
    return best;
  }

  /** The cheapest path through all scores, in whole stamps. */
  private steps(white: number): number[] {
    const { choices, readings } = this;
    const costs = readings.map((seen) => Float32Array.from(choices, (n) => mismatch(seen, opacityFromStamps(n), white)));
    const m = choices.length;
    const from: Uint8Array[] = [];
    let total = Float64Array.from(costs[0] ?? []);
    for (let t = 1; t < costs.length; t++) {
      let best = 0;
      for (let k = 1; k < m; k++) if (total[k]! < total[best]!) best = k;
      const back = new Uint8Array(m);
      const next = new Float64Array(m);
      for (let k = 0; k < m; k++) {
        const stay = total[k]! <= total[best]! + CHANGE;
        back[k] = stay ? k : best;
        next[k] = (stay ? total[k]! : total[best]! + CHANGE) + costs[t]![k]!;
      }
      from.push(back);
      total = next;
    }
    if (!costs.length) return [];
    let k = 0;
    for (let i = 1; i < m; i++) if (total[i]! < total[k]!) k = i;
    this.total = total[k]!;
    const path = new Array<number>(costs.length);
    for (let t = costs.length - 1; t >= 0; t--) {
      path[t] = choices[k]!;
      if (t > 0) k = from[t - 1]![k]!;
    }
    return path;
  }

  /** Up to 24 cuts from the frames that have this strength, spread evenly. */
  samples(path: number[], stamps: number): YuvFrame[] {
    const mine = this.cuts.filter((c) => path[c.at] === stamps);
    const n = Math.min(24, mine.length);
    return Array.from({ length: n }, (_, i) => mine[Math.floor(((i + 0.5) / n) * mine.length)]!.cut);
  }
}
