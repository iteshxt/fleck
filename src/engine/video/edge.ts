// Light cleanup for logos that can simply be reversed. The formula is exact, but the encoder blurred
// the logo's edge a little, which leaves a faint outline. Two small corrections deal with it.
import { dilate, notFull, touched, type Plane } from "./plane.ts";

/** The pixels on both sides of the outline. */
function rim(q: Plane): Uint8Array {
  const a = dilate(touched(q.shape), q.w, q.h, 1);
  const b = dilate(notFull(q.shape), q.w, q.h, 1);
  return a.map((v, i) => (v && b[i] ? 1 : 0));
}

const REACH = 4;
const gauss = (d2: number) => Math.exp(-d2 / 4.5);

/** Nearby non-rim pixels and their interpolation weights, for pixel i. */
function neighbours(i: number, w: number, h: number, band: Uint8Array, minDist: number): [Int32Array, Float32Array] {
  const x = i % w;
  const y = (i / w) | 0;
  const at: number[] = [];
  const wt: number[] = [];
  let sum = 0;
  for (let b = Math.max(0, y - REACH); b <= Math.min(h - 1, y + REACH); b++)
    for (let a = Math.max(0, x - REACH); a <= Math.min(w - 1, x + REACH); a++) {
      const j = b * w + a;
      if (band[j] || Math.abs(a - x) + Math.abs(b - y) < minDist) continue;
      const g = gauss((a - x) ** 2 + (b - y) ** 2);
      at.push(j);
      wt.push(g);
      sum += g;
    }
  return [Int32Array.from(at), Float32Array.from(wt, (v) => v / sum)];
}

const mix = (v: Float32Array, at: Int32Array, wt: Float32Array): number => {
  let s = 0;
  for (let k = 0; k < at.length; k++) s += wt[k]! * v[at[k]!]!;
  return s;
};

/**
 * Per clip: measure the effective opacity of every rim pixel from the sampled frames and correct the mask.
 * Skipped when the picture hardly moves, because still texture would be mistaken for a mask error.
 */
export function trimAlpha(samples: Float32Array[], q: Plane): void {
  const n = samples.length;
  if (n < 6) return;
  const { w, h, white } = q;
  const band = rim(q);
  const old = q.alpha;
  const clean = samples.map((v) => v.map((p, i) => (p - old[i]! * white) / (1 - old[i]!)));

  // Energy of fine texture that is the same in all samples.
  const near = dilate(band, w, h, 3);
  let still = 0;
  let cnt = 0;
  for (let y = 2; y < h - 2; y++)
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (near[i]) continue;
      let m = 0;
      for (const v of clean) m += v[i]! - (v[i - 2]! + v[i + 2]! + v[i - 2 * w]! + v[i + 2 * w]!) / 4;
      still += (m / n) ** 2 * 0.8;
      cnt++;
    }
  still /= Math.max(1, cnt);
  if (still > 2) return;

  const out = old.slice();
  const bg = new Float32Array(n);
  for (let i = 0; i < band.length; i++) {
    if (!band[i]) continue;
    const [at, wt] = neighbours(i, w, h, band, 0);
    if (!at.length) continue;
    let sxy = 0;
    let sxx = 1e-6;
    for (let t = 0; t < n; t++) {
      bg[t] = mix(clean[t]!, at, wt);
      const c = white - bg[t]!;
      sxy += c * (samples[t]![i]! - bg[t]!);
      sxx += c * c;
    }
    let est = sxy / sxx;
    let err = 0;
    // Re-fit twice with outliers (scene edges) weighted down.
    for (let pass = 0; pass < 2; pass++) {
      let a = 0;
      let b = 1e-6;
      let ww = 0;
      err = 0;
      for (let t = 0; t < n; t++) {
        const c = white - bg[t]!;
        const o = samples[t]![i]! - bg[t]!;
        const e = o - est * c;
        const k = 1 / (1 + (e * e) / 36);
        a += k * c * o;
        b += k * c * c;
        err += k * e * e;
        ww += k;
      }
      est = a / b;
      sxx = b;
      err /= ww;
    }
    // Trust the change in proportion to how far it stands above its own uncertainty.
    const noise = (1.5 * err + still * still * n + (q.div === 2 ? 16 : 0)) / sxx;
    const d = Math.max(-0.25, Math.min(0.25, est - old[i]!));
    out[i] = old[i]! + (d * d * d) / (d * d + noise + 1e-7);
  }
  q.alpha = out;
}

/** Per frame: where the rim is much busier than the picture around it, pull it towards the interpolated value. */
export class EdgeShrink {
  private rimAt: Int32Array;
  private refAt: Int32Array;
  private rimN: [Int32Array, Float32Array][];
  private refN: [Int32Array, Float32Array][];
  /** For each rim pixel: reference pixels and rim pixels close to it. */
  private refNear: Int32Array[];
  private rimNear: [Int32Array, Float32Array][];
  private base: Float32Array;
  private rimE: Float32Array;
  private refE: Float32Array;

  constructor(q: Plane) {
    const { w, h } = q;
    const band = rim(q);
    const near = dilate(band, w, h, 4);
    const a: number[] = [];
    const b: number[] = [];
    for (let i = 0; i < band.length; i++) if (band[i]) a.push(i);
    else if (near[i]) b.push(i);
    this.rimAt = Int32Array.from(a);
    this.refAt = Int32Array.from(b);
    this.rimN = a.map((i) => neighbours(i, w, h, band, 0));
    // A rim pixel has no direct neighbours to lean on, so the reference must not use them either.
    this.refN = b.map((i) => neighbours(i, w, h, band, 2));
    const dist = (i: number, j: number) => Math.hypot((i % w) - (j % w), ((i / w) | 0) - ((j / w) | 0));
    this.refNear = a.map((i) => Int32Array.from(b.flatMap((j, k) => (dist(i, j) <= 5 ? [k] : []))));
    const reach = (w - 12 / q.div) / 6;
    this.rimNear = a.map((i) => {
      const at: number[] = [];
      const wt: number[] = [];
      let sum = 0;
      a.forEach((j, k) => {
        const d = dist(i, j);
        if (d > reach) return;
        at.push(k);
        wt.push(1 - d / (reach + 1));
        sum += 1 - d / (reach + 1);
      });
      return [Int32Array.from(at), Float32Array.from(wt, (v) => v / sum)];
    });
    this.base = new Float32Array(a.length);
    this.rimE = new Float32Array(a.length);
    this.refE = new Float32Array(b.length);
  }

  apply(v: Float32Array): void {
    const { rimAt, refAt, base, rimE, refE } = this;
    for (let k = 0; k < refAt.length; k++) {
      const [at, wt] = this.refN[k]!;
      refE[k] = (v[refAt[k]!]! - mix(v, at, wt)) ** 2;
    }
    for (let k = 0; k < rimAt.length; k++) {
      const [at, wt] = this.rimN[k]!;
      base[k] = mix(v, at, wt);
      rimE[k] = (v[rimAt[k]!]! - base[k]!) ** 2;
    }
    for (let k = 0; k < rimAt.length; k++) {
      const near = this.refNear[k]!;
      let t = 0;
      for (let q = 0; q < near.length; q++) t += refE[near[q]!]!;
      t /= Math.max(1, near.length);
      const e = mix(rimE, this.rimNear[k]![0], this.rimNear[k]![1]);
      const keep = Math.min(1, (t + 0.1) / (0.2 * e + 0.1));
      const i = rimAt[k]!;
      v[i] = base[k]! + keep * (v[i]! - base[k]!);
    }
  }
}
