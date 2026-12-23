// Second look at a cleaned frame. Taking the logo off multiplies the codec noise under it, which leaves fine specks.
// They are measured against the surroundings of the same frame, and only the excess is removed: real detail is as busy
// inside as outside and stays.
import { halve, renderShape, type Placement, type Rect, type YuvFrame } from "./mask.ts";
import { dilate, touched } from "./plane.ts";

interface Layer {
  w: number;
  h: number;
  inside: Int32Array;
  ring: Int32Array;
  data: Float32Array;
  base: Float32Array;
  energy: Float32Array;
  tmp: Float32Array;
}

/** 1-2-3-2-1-like weights: a Gaussian of about one pixel. */
const FINE = [0.4026, 0.2442, 0.0545];

/** Fine blur; the border repeats. */
function smooth(src: Float32Array, w: number, h: number, tmp: Float32Array, out: Float32Array): void {
  const [k0, k1, k2] = FINE as [number, number, number];
  const pass = (a: Float32Array, b: Float32Array, n: number, step: number, lines: number, next: number) => {
    for (let l = 0; l < lines; l++) {
      const o = l * next;
      for (let i = 0; i < n; i++) {
        const c = o + i * step;
        const m1 = i > 0 ? c - step : c;
        const m2 = i > 1 ? m1 - step : m1;
        const p1 = i < n - 1 ? c + step : c;
        const p2 = i < n - 2 ? p1 + step : p1;
        b[c] = k0 * a[c]! + k1 * (a[m1]! + a[p1]!) + k2 * (a[m2]! + a[p2]!);
      }
    }
  };
  pass(src, tmp, w, 1, h, w);
  pass(tmp, out, h, w, w, 1);
}

/** Mean over 5x5 pixels, twice, with running sums. In place. */
function spread(v: Float32Array, w: number, h: number, tmp: Float32Array): void {
  const R = 2;
  const pass = (a: Float32Array, b: Float32Array, n: number, step: number, lines: number, next: number) => {
    for (let l = 0; l < lines; l++) {
      const o = l * next;
      const at = (i: number) => a[o + (i < 0 ? 0 : i >= n ? n - 1 : i) * step]!;
      let s = 0;
      for (let j = -R; j <= R; j++) s += at(j);
      for (let i = 0; i < n; i++) {
        b[o + i * step] = s / (2 * R + 1);
        s += at(i + R + 1) - at(i - R);
      }
    }
  };
  for (let k = 0; k < 2; k++) {
    pass(v, tmp, w, 1, h, w);
    pass(tmp, v, h, w, w, 1);
  }
}

function median(at: Int32Array, v: Float32Array): number {
  const s = Float32Array.from(at, (i) => v[i]!).sort();
  return s[s.length >> 1] ?? 0;
}

export class SpeckCleaner {
  private layers: Layer[];

  /** `r` is the rectangle the frames given to `apply` are cut to. */
  constructor(p: Placement, r: Rect) {
    const shape = renderShape(p, r);
    const small = halve(shape, r.w, r.h);
    this.layers = [
      { s: shape, w: r.w, h: r.h },
      { s: small, w: r.w >> 1, h: r.h >> 1 },
      { s: small, w: r.w >> 1, h: r.h >> 1 },
    ].map(({ s, w, h }) => {
      const area = dilate(touched(s), w, h, 1);
      const gap = dilate(area, w, h, 2);
      const ring = dilate(gap, w, h, Math.max(3, Math.round(w * 0.09)));
      const at = (keep: (i: number) => boolean) => Int32Array.from(Array.from(s.keys()).filter(keep));
      const F = () => new Float32Array(w * h);
      return { w, h, inside: at((i) => area[i]! > 0), ring: at((i) => ring[i]! > 0 && !gap[i]), data: F(), base: F(), energy: F(), tmp: F() };
    });
  }

  /** Cleans one cut-out in place. */
  apply(f: YuvFrame): void {
    [f.y, f.u, f.v].forEach((px, i) => {
      const { data, base, energy, tmp, w, h, inside, ring } = this.layers[i]!;
      data.set(px);
      smooth(data, w, h, tmp, base);
      for (let k = 0; k < data.length; k++) energy[k] = (data[k]! - base[k]!) ** 2;
      spread(energy, w, h, tmp);
      const usual = median(ring, energy);
      // The cap keeps strong real edges: they stand far above the noise
      const limit = (median(inside, energy) - usual) * 1.5;
      if (limit <= 0.05) return;
      for (const k of inside) {
        const e = energy[k]!;
        if (e <= usual) continue;
        const v = base[k]! + (data[k]! - base[k]!) * (1 - Math.min(e - usual, limit) / e) + 0.5;
        px[k] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    });
  }
}
