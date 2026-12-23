// Finds and removes the visible Gemini sparkle logo from a still image. No dependencies; runs in browsers, workers and Node 24.
//
// Model: observed = (1 - a*s) * original + a*s * 255, with s = logo coverage 0..1 and a = peak opacity (0.502).
// Written on the distance to white, D = 255 - value, the logo is a pure gain: D_observed = (1 - a*s) * D_original.
import { hasHalo, secondPass } from './second-pass.ts';
import { IMAGE_MASK, decodeMask } from '../masks.ts';

export interface Box { x: number; y: number; width: number; height: number }
export type Method = 'standard' | 'scaled' | 'search' | 'none';
export interface Detection {
  found: boolean;
  /** Logo box in image pixels. Fractional for resized images; may extend past the image if the logo was cut. Null if not found. */
  box: Box | null;
  /** 0..1. At or above 0.5 means found. */
  confidence: number;
  /** Opacity measured in this image (0.502 on untouched files). 0 if not found. */
  opacity: number;
  /** standard = known position; scaled = known layout after a resize; search = found elsewhere (crop, screenshot). */
  method: Method;
}
export interface RemovalResult extends Detection {
  /** Cleaned pixels in a new array, or the untouched input array itself if no logo was found. */
  pixels: Uint8ClampedArray;
}
export interface Options {
  /** Look for resized, cropped and embedded logos too. Default true. */
  wideSearch?: boolean;
  /** Repair of the leftover outline on lossy files. Default true. */
  edgeCleanup?: boolean;
  /** Calms leftover compression specks inside the logo box. Only runs when the first pass found some. Default true. */
  secondPass?: boolean;
}

export const PEAK = IMAGE_MASK.core;
const N = IMAGE_MASK.size;
const COVER = (() => { const m = decodeMask(IMAGE_MASK.b64); return m.map((v) => Math.min(1, v / PEAK)); })();

// ------------------------------------------------------------------ logo rendering at any position, size and resampling filter
export type Kernel = 'box' | 'linear' | 'cubic' | 'lanczos';
const KERNELS: Record<Kernel, { r: number; f: (t: number) => number }> = {
  box: { r: 0.5, f: (t) => (t < 0.5 ? 1 : t === 0.5 ? 0.5 : 0) },
  linear: { r: 1, f: (t) => (t < 1 ? 1 - t : 0) },
  cubic: { r: 2, f: (t) => (t < 1 ? (1.5 * t - 2.5) * t * t + 1 : t < 2 ? ((-0.5 * t + 2.5) * t - 4) * t + 2 : 0) },
  lanczos: { r: 3, f: (t) => (t === 0 ? 1 : t < 3 ? (3 * Math.sin(Math.PI * t) * Math.sin((Math.PI * t) / 3)) / (Math.PI * Math.PI * t * t) : 0) },
};

/** Half-size copy of the logo, enough for screening at about 24px. */
const COVER_HALF = (() => { const h = N / 2, c = new Float32Array(h * h); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) c[(y >> 1) * h + (x >> 1)] += COVER[y * N + x] / 4; return c; })();

/** Per output pixel: first source index and weights. Source outside the mask counts as zero coverage. */
function axisWeights(start: number, size: number, from: number, count: number, k: Kernel, N: number): { i0: Int32Array; n: number; w: Float32Array } {
  const ratio = N / size, sc = Math.max(1, ratio), rad = KERNELS[k].r * sc, n = Math.ceil(rad * 2) + 1;
  const i0 = new Int32Array(count), w = new Float32Array(count * n);
  for (let p = 0; p < count; p++) {
    const c = (from + p + 0.5 - start) * ratio, a = Math.ceil(c - rad - 0.5);
    let sum = 0;
    i0[p] = a;
    for (let j = 0; j < n; j++) { const v = KERNELS[k].f(Math.abs(a + j + 0.5 - c) / sc); w[p * n + j] = v; sum += v; }
    for (let j = 0; j < n; j++) w[p * n + j] /= sum;
  }
  return { i0, n, w };
}

interface Rect { x: number; y: number; w: number; h: number }
function renderCover(r: Rect, x: number, y: number, size: number, k: Kernel, shape = COVER): Float32Array {
  const N = Math.sqrt(shape.length), X = axisWeights(x, size, r.x, r.w, k, N), Y = axisWeights(y, size, r.y, r.h, k, N);
  const tmp = new Float32Array(N * r.w), out = new Float32Array(r.w * r.h);
  let j0 = N, j1 = 0; for (let q = 0; q < r.h; q++) { j0 = Math.min(j0, Y.i0[q]); j1 = Math.max(j1, Y.i0[q] + Y.n); }
  for (let j = Math.max(0, j0), je = Math.min(N, j1); j < je; j++) for (let p = 0; p < r.w; p++) {
    let v = 0; const a = X.i0[p];
    for (let i = a < 0 ? -a : 0, e = Math.min(X.n, N - a); i < e; i++) v += X.w[p * X.n + i] * shape[j * N + a + i];
    tmp[j * r.w + p] = v;
  }
  for (let q = 0; q < r.h; q++) {
    const a = Y.i0[q];
    for (let i = Math.max(0, -a), e = Math.min(Y.n, N - a); i < e; i++) {
      const w = Y.w[q * Y.n + i]; if (w === 0) continue;
      for (let p = 0, s = (a + i) * r.w, o = q * r.w; p < r.w; p++) out[o + p] += w * tmp[s + p];
    }
  }
  for (let i = 0; i < out.length; i++) if (Math.abs(out[i]) < 0.004) out[i] = 0;   // sharpening filters overshoot slightly past 0 and 1
  return out;
}

// ------------------------------------------------------------------ evidence at one candidate position
interface Img { d: Uint8ClampedArray; w: number; h: number }
interface Patch { r: Rect; D: Float32Array }            // D = 255 - value, 3 channels interleaved
function patchAt(im: Img, x: number, y: number, size: number, pad: number): Patch | null {
  const x0 = Math.max(0, Math.floor(x - pad)), y0 = Math.max(0, Math.floor(y - pad));
  const x1 = Math.min(im.w, Math.ceil(x + size + pad)), y1 = Math.min(im.h, Math.ceil(y + size + pad));
  if (x1 - x0 < 6 || y1 - y0 < 6) return null;
  const r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, D = new Float32Array(r.w * r.h * 3);
  for (let q = 0, o = 0; q < r.h; q++) for (let p = 0, i = ((y0 + q) * im.w + x0) * 4; p < r.w; p++, i += 4) {
    D[o++] = 255 - im.d[i]; D[o++] = 255 - im.d[i + 1]; D[o++] = 255 - im.d[i + 2];
  }
  return { r, D };
}

export interface Evidence {
  /** (edge energy with the logo left in - edge energy after removal) / energy of the predicted outline. +1 perfect, -1 no logo. */
  fit: number;
  /** Same difference in units of its own spread: how unlikely it is by chance. */
  t: number;
  /** Mean predicted outline step in levels; near 0 on white, where the logo is invisible. */
  step: number;
  /** Worst and second worst of 8 outline sectors. */
  sector: number; sector2: number;
  pairs: number;
  /** Edge energy removed, in levels. Over a fixed patch, maximising this is minimising what is left. */
  gain: number;
}
const EPS = 1.5;
const rho = (v: number) => Math.sqrt(v * v + EPS * EPS) - EPS;

/** Compares neighbouring pixels across the logo outline: does undoing the logo remove the step? */
function evidence(P: Patch, s: Float32Array, a: number, cx: number, cy: number, full: boolean): Evidence {
  const { r, D } = P, W = r.w, sd = new Float64Array(8), sp = new Float64Array(8);
  let sum = 0, sq = 0, pred = 0, n = 0, steps = 0;
  for (let y = 0; y < r.h; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, mp = 1 - a * s[p];
    for (let dir = 0; dir < 4; dir++) {
      const lag = dir < 2 ? 1 : 2, hor = (dir & 1) === 0;
      if (hor ? x + lag >= W : y + lag >= r.h) continue;
      const q = hor ? p + lag : p + lag * W, ds = s[p] - s[q];
      if (ds < 0.06 && ds > -0.06) continue;
      const mq = 1 - a * s[q], mm = 2 / (mp + mq);
      let d = 0, e = 0;
      for (let c = 0; c < 3; c++) {
        const u = D[p * 3 + c], v = D[q * 3 + c], r1 = (u * mq - v * mp) * mm;
        d += rho(u - v) - rho(r1);
        const st = ((u + v) * (mp - mq)) / (mp + mq); e += rho(st); steps += st < 0 ? -st : st;   // step the logo alone would cause
      }
      sum += d; sq += d * d; pred += e; n++;
      if (full) {
        const ox = r.x + x + 0.5 - cx, oy = r.y + y + 0.5 - cy;
        const k = (ox > 0 ? 1 : 0) + (oy > 0 ? 2 : 0) + (Math.abs(ox) > Math.abs(oy) ? 4 : 0); sd[k] += d; sp[k] += e;
      }
    }
  }
  let sector = 1, sector2 = 1;
  if (full) for (let k = 0; k < 8; k++) if (sp[k] > pred * 0.02) {
    const f = sd[k] / sp[k]; if (f < sector) { sector2 = sector; sector = f; } else if (f < sector2) sector2 = f;
  }
  return { fit: pred > 0 ? sum / (pred + n * 0.5) : -1, t: sq > 0 ? sum / Math.sqrt(sq) : 0, step: n ? steps / n / 3 : 0, sector, sector2, pairs: n, gain: sum };
}

interface Place { x: number; y: number; size: number }
const pad = (size: number) => Math.max(3, size * 0.06);
const onRay = (w: number, h: number, size: number): Place => ({ size, x: w - (size * 5) / 3, y: h - (size * 5) / 3 });   // margin is always 2/3 of the logo

function probe(im: Img, at: Place, kernel: Kernel, a = PEAK): Evidence | null {
  const P = patchAt(im, at.x, at.y, at.size, pad(at.size)); if (!P) return null;
  return evidence(P, renderCover(P.r, at.x, at.y, at.size, kernel), a, at.x + at.size / 2, at.y + at.size / 2, true);
}

/** Hill climb over position and size on a fixed patch. Coordinates are in patch-image pixels. */
function climb(P: Patch, from: Place, step: number, min: number, kernel: Kernel, ray: { w: number; h: number } | null, shape = COVER): Place & { gain: number } {
  const lo = from.size * 0.82, hi = from.size * 1.22;
  const score = (c: Place) => evidence(P, renderCover(P.r, c.x, c.y, c.size, kernel, shape), PEAK, 0, 0, false).gain;
  let c = from, best = score(from), st = step;
  while (st >= min) {
    let better = false; const { x, y, size } = c;
    const moves: Place[] = ray ? [onRay(ray.w, ray.h, size + st), onRay(ray.w, ray.h, size - st)]
      : [{ x: x + st, y, size }, { x: x - st, y, size }, { x, y: y + st, size }, { x, y: y - st, size },
         { x: x - st / 2, y: y - st / 2, size: size + st }, { x: x + st / 2, y: y + st / 2, size: size - st }];
    for (const m of moves) if (m.size > lo && m.size < hi) { const v = score(m); if (v > best) { best = v; c = m; better = true; } }
    if (!better) st /= 2;
  }
  return { ...c, gain: best };
}
function refine(im: Img, from: Place, step: number, min: number, kernel: Kernel, ray: boolean): (Place & { gain: number }) | null {
  const m = pad(from.size) + step * 3 + 1, P = patchAt(im, from.x, from.y, from.size, m);
  return P && climb(P, from, step, min, kernel, ray ? im : null);
}

/** Same as patchAt but area-averaged by a whole factor f, for quick work on large logos. Patch coordinates = image coordinates / f, offset by (ox, oy). */
function smallPatch(im: Img, at: Place, margin: number, f: number, ox: number, oy: number): Patch | null {
  const x0 = Math.max(0, Math.floor((at.x - margin - ox) / f)), y0 = Math.max(0, Math.floor((at.y - margin - oy) / f));
  const x1 = Math.min(Math.floor((im.w - ox) / f), Math.ceil((at.x + at.size + margin - ox) / f)), y1 = Math.min(Math.floor((im.h - oy) / f), Math.ceil((at.y + at.size + margin - oy) / f));
  if (x1 - x0 < 6 || y1 - y0 < 6) return null;
  const r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, D = new Float32Array(r.w * r.h * 3), n = 1 / (f * f);
  for (let y = 0; y < r.h * f; y++) { const row = ((y0 * f + oy + y) * im.w + x0 * f + ox) * 4, o = Math.floor(y / f) * r.w * 3;
    for (let x = 0, i = row; x < r.w * f; x++, i += 4) { const q = o + Math.floor(x / f) * 3; D[q] += (255 - im.d[i]) * n; D[q + 1] += (255 - im.d[i + 1]) * n; D[q + 2] += (255 - im.d[i + 2]) * n; } }
  return { r, D };
}

/** Opacity that best removes the outline. */
function measureOpacity(im: Img, at: Place, kernel: Kernel): number {
  const P = patchAt(im, at.x, at.y, at.size, pad(at.size)); if (!P) return 0;
  const s = renderCover(P.r, at.x, at.y, at.size, kernel);
  let best = 0, top = 0;
  for (let st = 0.08, lo = 0.08, hi = 0.96; st > 0.002; lo = best - st, hi = best + st, st /= 4)
    for (let a = lo; a <= hi + 1e-9; a += st) if (a > 0 && a < 0.985) { const g = evidence(P, s, a, 0, 0, false).gain; if (g > top) { top = g; best = a; } }
  return best;
}

// ------------------------------------------------------------------ coarse search: the same outline test on a small gray copy, at every position and size
interface Coarse extends Place { v: number }
const TC = 12, TP = 2, TW = TC + 2 * TP;               // logo drawn 12px wide with a 2px rim
/** Pixel pairs that straddle the outline: offsets, and gains normalised to mean 1. Ordered so that any prefix is spread over the whole outline. */
const PAIRS = (() => {
  const s = renderCover({ x: 0, y: 0, w: TW, h: TW }, TP, TP, TC, 'box'), list: { x: number; y: number; u: number; v: number; mp: number; mq: number }[] = [];
  for (let y = 0; y < TW; y++) for (let x = 0; x < TW; x++) for (const [u, v] of [[x + 2, y], [x, y + 2]]) {
    if (u >= TW || v >= TW) continue;
    const a = 1 - PEAK * s[y * TW + x], b = 1 - PEAK * s[v * TW + u]; if (Math.abs(a - b) > 0.14) list.push({ x, y, u, v, mp: (2 * a) / (a + b), mq: (2 * b) / (a + b) });
  }
  return list.map((p, i) => ({ p, k: (i * 0.618034) % 1 })).sort((a, b) => a.k - b.k).map((q) => q.p).slice(0, 84);
})();

interface Plane { d: Float32Array; w: number; h: number }
function halve(a: Plane): Plane {
  const w = a.w >> 1, h = a.h >> 1, d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, o = y * w, i = y * 2 * a.w; x < w; x++, i += 2, o++) d[o] = (a.d[i] + a.d[i + 1] + a.d[i + a.w] + a.d[i + a.w + 1]) * 0.25;
  return { d, w, h };
}
/** Area-averaged resize by a factor f >= 1. */
function shrink(a: Plane, f: number): Plane {
  const w = Math.max(1, Math.floor(a.w / f)), h = Math.max(1, Math.floor(a.h / f)), tmp = new Float32Array(w * a.h), out = new Float32Array(w * h);
  const spans = (n: number, len: number) => Array.from({ length: n }, (_, x) => {
    const s = x * f, e = Math.min(len, s + f), c: number[] = [];
    for (let i = Math.floor(s), i1 = Math.min(len - 1, Math.ceil(e) - 1); i <= i1; i++) c.push(i, (Math.min(e, i + 1) - Math.max(s, i)) / (e - s));
    return c;
  });
  const cols = spans(w, a.w), rows = spans(h, a.h);
  for (let y = 0, o = 0; y < a.h; y++) for (let x = 0; x < w; x++, o++) { const c = cols[x]; let v = 0; for (let j = 0; j < c.length; j += 2) v += c[j + 1] * a.d[y * a.w + c[j]]; tmp[o] = v; }
  for (let y = 0; y < h; y++) { const c = rows[y]; for (let j = 0; j < c.length; j += 2) for (let x = 0, k = c[j + 1], p = c[j] * w, o = y * w; x < w; x++) out[o + x] += k * tmp[p + x]; }
  return { d: out, w, h };
}

function coarseScale(L: Plane, f: number, size: number, out: Coarse[]): void {
  const over = Math.round(TC * 0.62) + TP, w = L.w + 2 * over, h = L.h + 2 * over, n = PAIRS.length, FLOOR = 0.12;       // logos may hang out of the image by up to 62%
  const d = new Float32Array(w * h).fill(-1); for (let y = 0; y < L.h; y++) d.set(L.d.subarray(y * L.w, (y + 1) * L.w), (y + over) * w + over);   // -1 = outside
  const pi = new Int32Array(n), qi = new Int32Array(n), mp = new Float32Array(n), mq = new Float32Array(n), dm = new Float32Array(n);
  PAIRS.forEach((p, i) => { pi[i] = p.y * w + p.x; qi[i] = p.v * w + p.u; mp[i] = p.mp; mq[i] = p.mq; dm[i] = Math.abs(p.mp - p.mq) / 2; });
  const cell = 3, gw = Math.ceil(w / cell) + 1, cells = new Map<number, Coarse>();                                        // best hit per 3x3 cell
  for (let y = 0; y + TW <= h; y++) for (let x = 0; x + TW <= w; x++) {
    let sum = 0, pred = 0, used = 0, i = 0, stop = 12; const o = y * w + x;
    for (; i < n; i++) {
      if (i === stop) { if (sum < pred * (i < 20 ? -0.3 : i < 30 ? -0.12 : i < 40 ? 0 : 0.04)) break; stop += 12; }       // most places fail after a few pairs
      const a = d[o + pi[i]], b = d[o + qi[i]]; if (a < 0 || b < 0) continue;
      const r0 = a - b, r1 = a * mq[i] - b * mp[i]; used++;
      sum += (r0 < 0 ? -r0 : r0) - (r1 < 0 ? -r1 : r1); pred += (a + b) * dm[i];
    }
    if (i < n || used < n * 0.2) continue;
    const v = (sum / (pred + used * 0.5)) * Math.sqrt(used / n); if (v < FLOOR) continue;
    const key = Math.floor(y / cell) * gw + Math.floor(x / cell), old = cells.get(key);
    if (!old || old.v < v) cells.set(key, { x: (x - over + TP) * f, y: (y - over + TP) * f, size, v });
  }
  for (const c of cells.values()) out.push(c);
}

/** Candidates anywhere in the image, best first. */
function coarseSearch(im: Img, limit: number): Coarse[] {
  const long = Math.max(im.w, im.h), min = Math.max(14, long * 0.018), max = Math.min(260, Math.min(im.w, im.h) * 1.2);
  const base = new Float32Array(im.w * im.h); for (let i = 0, o = 0; o < base.length; i += 4) base[o++] = 255 - (im.d[i] + im.d[i + 1] + im.d[i + 2]) / 3;
  let level: Plane = { d: base, w: im.w, h: im.h }, k = 1; const all: Coarse[] = [];
  for (let size = min; size <= max; size *= 1.12) {
    const f = size / TC; while (f / k >= 2) { level = halve(level); k *= 2; }
    const g = Math.max(1, f / k); coarseScale(shrink(level, g), g * k, g * k * TC, all);
  }
  return spread(all, limit);
}
/** Best first, dropping near duplicates. */
function spread(all: Coarse[], limit: number): Coarse[] {
  all.sort((a, b) => b.v - a.v); const keep: Coarse[] = [];
  for (const c of all) {
    if (keep.length >= limit) break;
    if (!keep.some((q) => Math.hypot(c.x + c.size / 2 - q.x - q.size / 2, c.y + c.size / 2 - q.y - q.size / 2) < 0.12 * Math.max(c.size, q.size) && Math.abs(Math.log(c.size / q.size)) < 0.25)) keep.push(c);
  }
  return keep;
}

// ------------------------------------------------------------------ decision
const KERNEL_LIST: Kernel[] = ['box', 'linear', 'cubic', 'lanczos'];
export interface Match extends Evidence, Place { kernel: Kernel; opacity: number; method: Method; score: number }

const leaves = (im: Img, c: Place) => c.x < -1 || c.y < -1 || c.x + c.size > im.w + 1 || c.y + c.size > im.h + 1;

/** How far past the thresholds a candidate is: 1 = just accepted. `strict` applies to logos found away from the known layout. */
function judge(e: Evidence, opacity: number, strict: boolean, cut: boolean): number {
  const q = strict ? [e.fit / 0.3, e.t / 9, (e.sector2 + 0.1) / 0.2] : [e.fit / 0.08, e.t / 4, (e.sector2 + 0.25) / 0.2];
  // blur and JPEG lower the measured value, hardly anything raises it
  if (cut) q.push(e.fit / 0.4, e.t / 10, e.sector / 0.15);                                 // part of the logo is off the image: fewer pixels, ask for more
  const off = opacity < PEAK ? (PEAK - opacity) / (strict ? 0.08 : 0.22) : (opacity - PEAK) / (strict ? 0.05 : 0.14);
  if (e.step < 0.7) return 0;                                                            // white on white: nothing visible to judge or remove
  return Math.max(0, Math.min(...q, off > 1 ? 1 / (off * off) : 9));
}
function match(im: Img, at: Place, kernels: Kernel[], method: Method): Match | null {
  let best: { e: Evidence; k: Kernel } | null = null;
  for (const k of kernels) { const e = probe(im, at, k); if (e && (!best || e.gain > best.e.gain * 1.015)) best = { e, k }; }   // the first filter wins near ties
  if (!best) return null;
  const opacity = best.e.gain > 0 ? measureOpacity(im, at, best.k) : 0;
  return { ...best.e, ...at, kernel: best.k, opacity, method, score: judge(best.e, opacity, method === 'search', leaves(im, at)) };
}
/** Four-pointed stars with other proportions. A real logo is never explained better by one of these. */
const RIVALS = [[0.42, 1.6], [0.45, 1.6], [0.5, 1.3], [0.667, 1], [0.8, 1]].map(([p, grow]) => {
  const c = new Float32Array(N * N), q = 4;
  for (let y = 0; y < N * q; y++) for (let x = 0; x < N * q; x++) {
    const u = Math.abs((x + 0.5) / (N * q) - 0.5) * 2, v = Math.abs((y + 0.5) / (N * q) - 0.5) * 2;
    if (u ** p + v ** p < 1) c[Math.floor(y / q) * N + Math.floor(x / q)] += 1 / (q * q);
  }
  return { shape: c, grow };
});
function rivalWins(im: Img, m: Place, kernel: Kernel, gain: number): boolean {
  const P = patchAt(im, m.x, m.y, m.size, m.size * 0.45); if (!P) return false;
  return RIVALS.some(({ shape, grow }) => { const size = m.size * grow, d = (size - m.size) / 2;
    return climb(P, { x: m.x - d, y: m.y - d, size }, m.size * 0.04, m.size * 0.005, kernel, null, shape).gain > gain * 1.01; });
}

/** Full-resolution refinement with every resampling filter, keeps the best. */
function polish(im: Img, from: Place, step: number, method: Method): Match | null {
  const a = refine(im, from, step, 0.1, 'linear', method === 'scaled'); if (!a) return null;
  const quick = match(im, { x: a.x, y: a.y, size: a.size }, ['linear'], method); if (!quick || quick.score < 0.6) return quick;
  let best: (Place & { gain: number }) | null = null, kernel: Kernel = 'linear';
  for (const k of KERNEL_LIST) { const r = refine(im, a, 0.2, 0.025, k, method === 'scaled'); if (r && (!best || r.gain > best.gain)) { best = r; kernel = k; } }
  if (!best) return null;
  let final: Place & { gain: number } = best;
  // unscaled crops: whole-pixel position and original size give an exact inverse
  let whole = false;
  for (const size of [96, 48]) if (!whole && Math.abs(final.size - size) < size * 0.02) {
    const c: Place = { x: Math.round(final.x + (final.size - size) / 2), y: Math.round(final.y + (final.size - size) / 2), size };
    const e = probe(im, c, 'box'); if (e && e.gain > final.gain * 0.985) { final = { ...c, gain: e.gain }; kernel = 'box'; whole = true; }
  }
  if (!whole) final = refine(im, final, 0.04, 0.005, kernel, false) ?? final;       // resized: settle the last hundredths of a pixel
  const m = match(im, { x: final.x, y: final.y, size: final.size }, [kernel], method);
  if (m && method === 'search' && m.score >= 1 && rivalWins(im, m, kernel, m.gain)) m.score = 0.5;
  return m;
}
/** Logo cut by the image edge: its true size is ambiguous, so also try the two original sizes, keeping one side or the centre fixed. */
function uncut(im: Img, c: Place): Place {
  if (!leaves(im, c) || (probe(im, c, 'linear')?.fit ?? 0) < 0.1) return c;
  let best = c, g = refine(im, c, 0.5, 0.25, 'linear', false)?.gain ?? 0;
  for (const size of [96, 48]) if (size > c.size * 0.7 && size < c.size * 1.5) for (const ax of [0, 0.5, 1]) for (const ay of [0, 0.5, 1]) {
    const r = refine(im, { size, x: c.x + (c.size - size) * ax, y: c.y + (c.size - size) * ay }, 1, 0.25, 'linear', false);
    if (r && r.gain > g) { g = r.gain; best = r; }
  }
  return best;
}

function findStandard(im: Img): Match | null {
  const sizes = im.w > 1024 && im.h > 1024 ? [96, 48] : [48, 96]; let best: Match | null = null;
  for (const size of sizes) {
    if (Math.min(im.w, im.h) < size * 2) continue;
    const m = match(im, onRay(im.w, im.h, size), size === 96 ? ['box'] : KERNEL_LIST, 'standard');
    if (m && (!best || m.score > best.score)) best = m;
  }
  return best;
}
/** Uncropped but resized: position follows from size, so scan the single unknown. */
function findScaled(im: Img): Match | null {
  const tops: Coarse[] = [], max = Math.min(300, Math.min(im.w, im.h) * 0.4);
  for (let f = 1, lo = 11; lo < max; f = f === 1 ? 2 : f * 2, lo = 16 * f) {
    const hi = Math.min(max, f === 1 ? 32 : 32 * f), at = onRay(im.w, im.h, hi), P = smallPatch(im, at, 4 * f, f, im.w % f, im.h % f); if (!P) continue;
    // hi/f = 32px logo at this level; patch is anchored to the bottom-right corner
    for (let size = lo; size < hi; size *= 1.012) {
      const c = onRay(im.w, im.h, size), x = (c.x - (im.w % f)) / f, y = (c.y - (im.h % f)) / f;
      const e = evidence(P, renderCover(P.r, x, y, size / f, 'linear', COVER_HALF), PEAK, 0, 0, false);
      if (e.fit > 0.05 && e.t > 3) tops.push({ ...c, v: e.t * e.fit });
    }
  }
  return pickBest(im, tops, 4, (c) => polish(im, c, Math.max(0.3, c.size * 0.012), 'scaled'));
}
function pickBest(im: Img, tops: Coarse[], limit: number, finish: (c: Place) => Match | null): Match | null {
  tops.sort((a, b) => b.v - a.v);
  const keep: Place[] = []; let best: Match | null = null;
  for (const c of tops) {
    if (keep.length >= limit) break;
    if (keep.some((q) => Math.abs(q.size - c.size) < 0.08 * q.size && Math.hypot(q.x - c.x, q.y - c.y) < 0.15 * q.size)) continue;
    keep.push(c); const m = finish(c); if (m && (!best || m.score * Math.sqrt(m.pairs) > best.score * Math.sqrt(best.pairs))) best = m;
    if (best && best.score > 1.6) break;
  }
  return best;
}
function findAnywhere(im: Img): Match | null {
  const tops: Coarse[] = [];
  for (const c of coarseSearch(im, 32)) {
    const f = Math.max(1, Math.round(c.size / 24)), s = c.size / f, P = smallPatch(im, c, c.size * 0.2 + 2 * f, f, 0, 0); if (!P) continue;
    const at = { x: c.x / f, y: c.y / f, size: s }; if (evidence(P, renderCover(P.r, at.x, at.y, s, 'linear', COVER_HALF), PEAK, 0, 0, false).fit < -0.35) continue;
    const r = climb(P, at, s * 0.05, 0.25, 'linear', null, COVER_HALF);
    const e = evidence(P, renderCover(P.r, r.x, r.y, r.size, 'linear', COVER_HALF), PEAK, 0, 0, false);
    if (e.fit > 0.15 && e.t > 4) tops.push({ x: r.x * f, y: r.y * f, size: r.size * f, v: e.t * e.fit });
  }
  return pickBest(im, tops, 5, (c) => polish(im, uncut(im, c), Math.max(0.2, c.size * 0.012), 'search'));
}

function findMatch(im: Img, wide: boolean): Match | null {
  if (im.w < 24 || im.h < 24) return null;
  const std = findStandard(im); if (std && std.score >= 1.6) return std;
  if (!wide) return std;
  const scaled = findScaled(im);
  let best = std; if (scaled && scaled.score > (best?.score ?? 0) * 1.15) best = scaled;
  if (best && best.score >= 1) return best;
  const any = findAnywhere(im); return any && any.score > (best?.score ?? 0) ? any : best;
}

// ------------------------------------------------------------------ removal
/** Coverage as a 4:2:0 file stores it for colour: averaged over 2x2 blocks, then spread back with the decoder's triangle filter. */
function chromaCover(s: Float32Array, r: Rect): Float32Array {
  const gx0 = r.x >> 1, gy0 = r.y >> 1, w = ((r.x + r.w - 1) >> 1) - gx0 + 1, h = ((r.y + r.h - 1) >> 1) - gy0 + 1, sum = new Float32Array(w * h), n = new Float32Array(w * h), out = new Float32Array(s.length);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const g = (((r.y + y) >> 1) - gy0) * w + ((r.x + x) >> 1) - gx0; sum[g] += s[y * r.w + x]; n[g]++; }
  for (let g = 0; g < sum.length; g++) sum[g] /= n[g];
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const X = r.x + x, Y = r.y + y, cx = (X >> 1) - gx0, cy = (Y >> 1) - gy0, nx = Math.min(w - 1, Math.max(0, cx + (X & 1 ? 1 : -1))), ny = Math.min(h - 1, Math.max(0, cy + (Y & 1 ? 1 : -1)));
    out[y * r.w + x] = (9 * sum[cy * w + cx] + 3 * sum[cy * w + nx] + 3 * sum[ny * w + cx] + sum[ny * w + nx]) / 16;
  }
  return out;
}

/** Leftover colour steps in the patch after undoing the logo with coverage c. */
function chromaEnergy(P: Patch, c: Float32Array): number {
  const { r, D } = P, n = c.length, U = new Float32Array(n), V = new Float32Array(n);
  for (let i = 0; i < n; i++) { const m = 1 - PEAK * c[i], R = D[i * 3], G = D[i * 3 + 1], B = D[i * 3 + 2]; U[i] = (-0.168736 * R - 0.331264 * G + 0.5 * B) / m; V[i] = (0.5 * R - 0.418688 * G - 0.081312 * B) / m; }
  let e = 0;
  for (let y = 0; y + 1 < r.h; y++) for (let x = 0; x + 1 < r.w; x++) { const i = y * r.w + x; e += Math.abs(U[i] - U[i + 1]) + Math.abs(U[i] - U[i + r.w]) + Math.abs(V[i] - V[i + 1]) + Math.abs(V[i] - V[i + r.w]); }
  return e;
}

/** Signed distance to the logo outline in pixels, positive inside, exact enough within +-6px. */
function outlineDistance(s: Float32Array, r: Rect): Float32Array {
  const W = r.w, out = new Float32Array(s.length).fill(99), R = 6;
  for (let i = 0; i < s.length; i++) {
    const x = i % W, y = (i / W) | 0, v = s[i];
    // outline crossings between this pixel and its right / lower neighbour
    for (const j of [x + 1 < W ? i + 1 : -1, y + 1 < r.h ? i + W : -1]) {
      if (j < 0 || (v < 0.5) === (s[j] < 0.5)) continue;
      const t = (0.5 - v) / (s[j] - v), cx = j === i + 1 ? x + t : x, cy = j === i + 1 ? y : y + t;
      for (let q = Math.max(0, y - R); q <= Math.min(r.h - 1, y + R); q++) for (let p = Math.max(0, x - R); p <= Math.min(W - 1, x + R); p++) {
        const d = Math.hypot(p - cx, q - cy), o = q * W + p; if (d < out[o]) out[o] = d;
      }
    }
  }
  for (let i = 0; i < out.length; i++) if (s[i] < 0.5) out[i] = -out[i];
  return out;
}

const OUTLINE_GATE = 2;            // outline deviation, relative to texture, above which it counts as visible
/** Undoes the blend in place on `out`. Touches only pixels the logo covers, inside the logo box. */
/** Returns true when compression leftovers were found along the outline. */
function erase(im: Img, m: Match, out: Uint8ClampedArray, cleanup: boolean): boolean {
  const P = patchAt(im, m.x, m.y, m.size, 9)!, { r, D } = P, W = r.w, n = W * r.h;
  const s = renderCover(r, m.x, m.y, m.size, m.kernel), sc = chromaCover(s, r);
  const split = chromaEnergy(P, sc) < chromaEnergy(P, s) * 0.98;            // colour was stored at half resolution
  const L = new Float32Array(n * 3);                                                       // restored distance to white
  for (let i = 0; i < n; i++) {
    const g = 1 / (1 - PEAK * s[i]), R = D[i * 3], G = D[i * 3 + 1], B = D[i * 3 + 2];
    if (split) {
      const y = 0.299 * R + 0.587 * G + 0.114 * B, h = 1 / (1 - PEAK * sc[i]);
      L[i * 3] = y * g + (R - y) * h; L[i * 3 + 1] = y * g + (G - y) * h; L[i * 3 + 2] = y * g + (B - y) * h;
    } else { L[i * 3] = R * g; L[i * 3 + 1] = G * g; L[i * 3 + 2] = B * g; }
  }
  const lossy = cleanup && cleanOutline(L, s, r);
  const x0 = Math.floor(m.x), y0 = Math.floor(m.y), x1 = Math.ceil(m.x + m.size), y1 = Math.ceil(m.y + m.size);
  for (let i = 0; i < n; i++) {
    const x = r.x + (i % W), y = r.y + ((i / W) | 0);
    if (x < x0 || x >= x1 || y < y0 || y >= y1 || !(s[i] !== 0 || (split && sc[i] > 0.02))) continue;
    const o = (y * im.w + x) * 4; for (let c = 0; c < 3; c++) out[o + c] = Math.round(255 - L[i * 3 + c]);
  }
  return lossy;
}
/**
 * Lossy files leave a thin light or dark line along the outline. Two corrections, both sized from the image itself:
 * the average profile across the outline is divided out, then outline pixels are pulled towards their surroundings in proportion to how
 * much more they deviate than ordinary pixels do. On lossless files the outline deviates no more than its surroundings and nothing is changed.
 */
function cleanOutline(L: Float32Array, s: Float32Array, r: Rect): boolean {
  const W = r.w, n = s.length, d = outlineDistance(s, r), REACH = 3, BINS = 2 * 2 * REACH + 1, OPEN = REACH * REACH;
  const ref = new Float32Array(n * 3), kind = new Uint8Array(n), err = new Float32Array(n);   // kind 1 = near the outline, 2 = ordinary pixel for comparison
  for (let i = 0; i < n; i++) {
    const near = Math.abs(d[i]) <= REACH, x = i % W, y = (i / W) | 0; if (!near && (x + y) % 2) continue;
    let w = 0, a = 0, b = 0, c = 0;                                                         // what the surroundings, 3 to 6px away, predict for this pixel
    for (let q = Math.max(0, y - 6); q <= Math.min(r.h - 1, y + 6); q++) for (let p = Math.max(0, x - 6); p <= Math.min(W - 1, x + 6); p++) {
      const o = q * W + p, r2 = (p - x) ** 2 + (q - y) ** 2; if (Math.abs(d[o]) <= REACH || r2 <= OPEN) continue;
      const k = Math.exp(-r2 / 14); w += k; a += k * L[o * 3]; b += k * L[o * 3 + 1]; c += k * L[o * 3 + 2];
    }
    if (w < 0.05) continue;
    ref[i * 3] = a / w; ref[i * 3 + 1] = b / w; ref[i * 3 + 2] = c / w; kind[i] = near ? 1 : 2;
    err[i] = ((ref[i * 3] - L[i * 3]) ** 2 + (ref[i * 3 + 1] - L[i * 3 + 1]) ** 2 + (ref[i * 3 + 2] - L[i * 3 + 2]) ** 2) / 3;
  }
  // per distance from the outline: size of the deviation, and the size texture alone would give right there
  const num = new Float64Array(BINS), den = new Float64Array(BINS), sq = new Float64Array(BINS), usual = new Float64Array(BINS), cnt = new Float64Array(BINS);
  const local = new Float32Array(n); let core = 0, coreUsual = 0;
  for (let i = 0; i < n; i++) if (kind[i] === 1) {
    const x = i % W, y = (i / W) | 0; let w = 0, m = 0;
    for (let q = Math.max(0, y - 7); q <= Math.min(r.h - 1, y + 7); q++) for (let p = Math.max(0, x - 7); p <= Math.min(W - 1, x + 7); p++) { const o = q * W + p; if (kind[o] === 2) { w++; m += err[o]; } }
    if (w < 5) { kind[i] = 0; continue; }
    local[i] = m / w + 0.35;                                                               // 0.35: rounding, doubled by the inverse
    const k = Math.round((d[i] + REACH) * 2); cnt[k]++; sq[k] += err[i]; usual[k] += local[i];
    for (let c = 0; c < 3; c++) { num[k] += ref[i * 3 + c]; den[k] += L[i * 3 + c]; }
    if (Math.abs(d[i]) <= 1) { core += err[i]; coreUsual += local[i]; }
  }
  if (core < coreUsual * OUTLINE_GATE) return false;                                                // no visible outline: leave the exact inverse alone
  const extra = new Float64Array(BINS), gain = new Float64Array(BINS).fill(1);
  for (let k = 0; k < BINS; k++) if (cnt[k] > 12 && den[k] > 0) {
    const e = sq[k] / cnt[k], u = usual[k] / cnt[k]; if (e < u * 1.1) continue;
    const gap = (num[k] - den[k]) / cnt[k] / 3, se = Math.sqrt(u / cnt[k]);
    const keep = Math.max(0, 1 - (2 * se / Math.max(1e-6, Math.abs(gap))) ** 2);           // ignore an average gap that texture alone explains
    gain[k] = 1 + (num[k] / den[k] - 1) * keep; extra[k] = Math.max(0, e - gap * gap * keep - u);
  }
  for (let i = 0; i < n; i++) if (kind[i] === 1 && s[i] > 0) {
    const v = (d[i] + REACH) * 2, k = Math.min(BINS - 2, Math.floor(v)), t = v - k, g = gain[k] * (1 - t) + gain[k + 1] * t, ex = extra[k] * (1 - t) + extra[k + 1] * t;
    if (g === 1 && ex === 0) continue;
    const f = ex / (ex + local[i]);
    for (let c = 0; c < 3; c++) L[i * 3 + c] = L[i * 3 + c] * g * (1 - f) + ref[i * 3 + c] * f;
  }
  return true;
}

// ------------------------------------------------------------------ public API
/** Looks for the logo without changing anything. */
export function detectLogo(rgba: Uint8ClampedArray, width: number, height: number, options: Options = {}): Detection {
  return describe(findMatch({ d: rgba, w: width, h: height }, options.wideSearch ?? true));
}
/** Finds the logo and removes it. The input array is never modified. */
export function removeLogo(rgba: Uint8ClampedArray, width: number, height: number, options: Options = {}): RemovalResult {
  if (rgba.length !== width * height * 4) throw new RangeError('rgba length must be width * height * 4');
  const im = { d: rgba, w: width, h: height }, m = findMatch(im, options.wideSearch ?? true), info = describe(m);
  if (!m || !info.found) return { ...info, pixels: rgba };
  const pixels = rgba.slice(), lossy = erase(im, m, pixels, options.edgeCleanup ?? true);
  if (info.box && (options.secondPass ?? true) && (lossy || hasHalo(pixels, width, height, info.box))) secondPass(pixels, width, height, info.box);
  return { ...info, pixels };
}
function describe(m: Match | null): Detection {
  const score = m?.score ?? 0, found = score >= 1, confidence = score / (1 + score);
  return m && found ? { found, box: { x: m.x, y: m.y, width: m.size, height: m.size }, confidence, opacity: m.opacity, method: m.method }
    : { found: false, box: null, confidence, opacity: 0, method: 'none' };
}
