import { LOGO_Y, LOGO_Y_FULL, STAMP, opacityFromStamps, renderShape, stampsFromOpacity, type Placement, type Rect, type YuvFrame } from "./mask.ts";

export interface LogoFound {
  found: true;
  placement: Placement;
  /** Opacity at the logo core: 0.3036 for a standard logo, 0.836 for the bright one. */
  opacity: number;
  /** How many standard stamps give that opacity (1 = standard, 5 = bright). */
  stamps: number;
  /** Logo luma: 233.35 for limited-range video, 253.35 for full range. */
  white: number;
  /** Outline match, 0..1. */
  score: number;
  /** Share of the usable sampled frames whose own opacity estimate agrees with the overall one. */
  agreement: number;
}
export interface LogoNotFound {
  found: false;
  score: number;
  reason: string;
}
export type Detection = LogoFound | LogoNotFound;

interface Field {
  gx: Float32Array;
  gy: Float32Array;
  w: number;
  h: number;
  /** Summed-area table of gx^2 + gy^2, (w + 1) x (h + 1). */
  sum: Float64Array;
}

function field(gx: Float32Array, gy: Float32Array, w: number, h: number): Field {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0, row = 0; x < w; x++) {
      const i = y * w + x;
      row += gx[i]! * gx[i]! + gy[i]! * gy[i]!;
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1]! + row;
    }
  return { gx, gy, w, h, sum };
}

/** Mean over frames of the contrast-limited luma gradient. The logo stands still, the scene does not. */
function gradients(frames: YuvFrame[], r: Rect): Field {
  const { w, h } = r;
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  for (const f of frames) {
    for (let y = 1; y < h - 1; y++) {
      let i = (r.y + y) * f.strideY + r.x + 1;
      for (let x = 1; x < w - 1; x++, i++) {
        const dx = f.y[i + 1]! - f.y[i - 1]!;
        const dy = f.y[i + f.strideY]! - f.y[i - f.strideY]!;
        const k = 1 / (Math.sqrt(dx * dx + dy * dy) + 12) / frames.length;
        gx[y * w + x]! += dx * k;
        gy[y * w + x]! += dy * k;
      }
    }
  }
  return field(gx, gy, w, h);
}

/** Area-average a field so that `scale` source pixels become one. */
function shrink(f: Field, scale: number): Field {
  const w = Math.floor(f.w / scale);
  const h = Math.floor(f.h / scale);
  const pass = (a: Float32Array, n: number, m: number, sn: number, horizontal: boolean): Float32Array => {
    // n: output length, m: number of lines, sn: input length
    const out = new Float32Array(n * m);
    for (let i = 0; i < n; i++) {
      const a0 = i * scale;
      const a1 = Math.min(sn, a0 + scale);
      for (let j = Math.floor(a0); j < a1; j++) {
        const k = (Math.min(a1, j + 1) - Math.max(a0, j)) / scale;
        for (let l = 0; l < m; l++) {
          if (horizontal) out[l * n + i]! += k * a[l * sn + j]!;
          else out[i * m + l]! += k * a[j * m + l]!;
        }
      }
    }
    return out;
  };
  const go = (a: Float32Array) => pass(pass(a, w, f.h, f.w, true), h, w, f.h, false);
  return field(go(f.gx), go(f.gy), w, h);
}

interface Template { i: Int32Array; gx: Float32Array; gy: Float32Array; norm: number; w: number; h: number }

/** Gradient template of the logo at a (possibly fractional) placement inside a w x h window. */
function template(p: Placement, w: number, h: number, stride: number): Template {
  const s = renderShape(p, { x: 0, y: 0, w, h });
  const idx: number[] = [];
  const gx: number[] = [];
  const gy: number[] = [];
  let e = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const dx = s[y * w + x + 1]! - s[y * w + x - 1]!;
      const dy = s[(y + 1) * w + x]! - s[(y - 1) * w + x]!;
      const m = dx * dx + dy * dy;
      if (m < 1e-3) continue;
      idx.push(y * stride + x);
      gx.push(dx);
      gy.push(dy);
      e += m;
    }
  return { i: Int32Array.from(idx), gx: Float32Array.from(gx), gy: Float32Array.from(gy), norm: Math.sqrt(e), w, h };
}

/** Normalised match of the template against the field at one offset. */
function match(f: Field, t: Template, o: number): number {
  let dot = 0;
  for (let k = 0; k < t.i.length; k++) dot += t.gx[k]! * f.gx[o + t.i[k]!]! + t.gy[k]! * f.gy[o + t.i[k]!]!;
  if (dot <= 0) return 0;
  const W = f.w + 1;
  const a = ((o / f.w) | 0) * W + (o % f.w);
  const b = a + t.h * W;
  const e = f.sum[b + t.w]! - f.sum[b]! - f.sum[a + t.w]! + f.sum[a]!;
  // The small constant stops flat, noise-only areas from scoring.
  return dot / (t.norm * Math.sqrt(e + 0.02 * t.w));
}

interface Cand { p: Placement; score: number }

function matchAt(f: Field, p: Placement): number {
  const pad = Math.ceil(p.size / 8);
  const x0 = Math.floor(p.x) - pad;
  const y0 = Math.floor(p.y) - pad;
  const n = Math.ceil(p.size) + 2 * pad + 1;
  if (x0 < 0 || y0 < 0 || x0 + n > f.w || y0 + n > f.h) return -1;
  return match(f, template({ ...p, x: p.x - x0, y: p.y - y0 }, n, n, f.w), y0 * f.w + x0);
}

const median = (a: number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1]! : 0;
};

/** Per-frame core opacity from pixel pairs just inside and just outside the outline. */
function opacities(frames: YuvFrame[], p: Placement, white: number): number[] {
  const pad = 6;
  const r: Rect = { x: Math.floor(p.x) - pad, y: Math.floor(p.y) - pad, w: Math.ceil(p.size) + 2 * pad, h: Math.ceil(p.size) + 2 * pad };
  const f0 = frames[0]!;
  const s = renderShape(p, r);
  const pairs: [number, number, number, number][] = [];
  const reach = Math.max(4, Math.round(p.size / 10));
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) {
      if (s[y * r.w + x]! < 0.985) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
        for (let d = 1; d <= reach; d++) {
          const X = x + dx * d;
          const Y = y + dy * d;
          if (X < 0 || Y < 0 || X >= r.w || Y >= r.h || X + r.x < 0 || Y + r.y < 0 || X + r.x >= f0.width || Y + r.y >= f0.height) break;
          if (s[Y * r.w + X]! < 0.01) {
            // one more pixel out: the first outside pixel often carries codec ringing
            const X2 = Math.min(r.w - 1, Math.max(0, X + dx));
            const Y2 = Math.min(r.h - 1, Math.max(0, Y + dy));
            if (X2 + r.x < f0.width && Y2 + r.y < f0.height) pairs.push([x + r.x, y + r.y, X2 + r.x, Y2 + r.y]);
            break;
          }
        }
    }
  return frames.map((f) => {
    // weighted median of (inside - outside) / (white - outside)
    const v: [number, number][] = [];
    let total = 0;
    for (const [ax, ay, bx, by] of pairs) {
      const o = f.y[by * f.strideY + bx]!;
      const w = white - o;
      if (w < 24) continue;
      v.push([(f.y[ay * f.strideY + ax]! - o) / w, w]);
      total += w;
    }
    if (v.length < pairs.length / 4) return NaN;
    v.sort((a, b) => a[0] - b[0]);
    let c = 0;
    for (const [a, w] of v) if ((c += w) >= total / 2) return a;
    return NaN;
  });
}

export interface DetectOptions {
  /** Outline match needed at the usual place and size (default 0.42) and anywhere else (default 0.52). */
  minScore?: number;
  minScoreElsewhere?: number;
  /** Set when the video says its luma is full range (0-255). Almost never the case. */
  fullRange?: boolean;
}

/**
 * Look for the logo in sampled frames (8 are enough, 24 also serve createRemover; spread them over the whole clip).
 * Searches the lower-right part of the picture for any size between 4 % and 13 % of the short side.
 */
export function detectLogo(frames: YuvFrame[], options: DetectOptions = {}): Detection {
  const f0 = frames[0];
  if (!f0) return { found: false, score: 0, reason: "no frames" };
  const W = f0.width;
  const H = f0.height;
  const short = Math.min(W, H);
  const span = Math.min(short, Math.max(96, Math.round(short * 0.42)));
  const r: Rect = { x: W - span, y: H - span, w: span, h: span };
  const all = gradients(frames, r);

  // 1. The usual place: 48 px box, 96 px margin at 720p, scaled with the short side.
  const k = short / 720;
  const cands: Cand[] = [];
  const consider = (p: Placement) => cands.push({ p, score: matchAt(all, p) });
  for (const s of new Set([k, 1])) {
    const p: Placement = { x: span - 144 * s, y: span - 144 * s, size: 48 * s };
    if (p.size < 14) continue;
    consider(p);
    if (s !== 1) consider({ ...p, from96: true });
  }
  let best = cands.reduce((a, b) => (b.score > a.score ? b : a));
  const usual = best.score >= 0.75;

  // 2. Anywhere in the lower right, any size.
  if (!usual) {
    const T = 16;
    const top: Cand[] = [];
    for (let size = Math.max(16, short * 0.04); size <= short * 0.13; size *= 1.08) {
      const sc = size / T;
      const g = sc > 1.01 || sc < 0.99 ? (sc >= 1 ? shrink(all, sc) : null) : all;
      const n = (g ? T : size) + 6;
      const src = g ?? all;
      const win = Math.ceil(n);
      const t = template({ x: 3, y: 3, size: g ? T : size }, win, win, src.w);
      const real = g ? sc : 1;
      for (let y = 0; y + win <= src.h; y++)
        for (let x = 0; x + win <= src.w; x++) {
          const score = match(src, t, y * src.w + x);
          if (score < 0.28) continue;
          top.push({ p: { x: (x + 3) * real, y: (y + 3) * real, size }, score });
        }
    }
    top.sort((a, b) => b.score - a.score);
    const kept: Cand[] = [];
    for (const c of top) {
      if (kept.length >= 8) break;
      if (kept.every((q) => Math.hypot(q.p.x - c.p.x, q.p.y - c.p.y) > 0.3 * c.p.size)) kept.push(c);
    }
    for (const c of kept) {
      // Refine position and size at full resolution, finishing on half pixels.
      let cur: Cand = { p: c.p, score: matchAt(all, c.p) };
      for (const step of [2, 1, 0.5]) {
        for (let pass = 0; pass < 6; pass++) {
          let improved = false;
          for (const [dx, dy, ds] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [-1, -1, 2], [1, 1, -2]] as const) {
            const p = { x: cur.p.x + dx * step, y: cur.p.y + dy * step, size: cur.p.size + ds * step };
            if (p.size < 14) continue;
            const s = matchAt(all, p);
            if (s > cur.score) { cur = { p, score: s }; improved = true; }
          }
          if (!improved) break;
        }
      }
      // Prefer whole pixels (an untouched 48 px logo) when they are as good.
      const q = { x: Math.round(cur.p.x), y: Math.round(cur.p.y), size: Math.round(cur.p.size) };
      for (const p of [q, { ...q, size: 48, x: Math.round(cur.p.x + (cur.p.size - 48) / 2), y: Math.round(cur.p.y + (cur.p.size - 48) / 2) }]) {
        const s = matchAt(all, p);
        if (s >= cur.score - 0.01) cur = { p, score: s };
      }
      if (cur.score > best.score + 0.03) best = cur;
    }
  }

  const atUsual = cands.some((c) => c.p.x === best.p.x && c.p.y === best.p.y && c.p.size === best.p.size);
  const need = atUsual ? (options.minScore ?? 0.42) : (options.minScoreElsewhere ?? 0.52);
  if (best.score < need) return { found: false, score: best.score, reason: "no logo outline" };

  const white = options.fullRange ? LOGO_Y_FULL : LOGO_Y;
  // 3. Is it a semi-transparent white overlay with one steady opacity?
  const p: Placement = { ...best.p, x: best.p.x + r.x, y: best.p.y + r.y };
  const per = opacities(frames, p, white).filter((a) => !Number.isNaN(a));
  if (per.length === 0) return { found: false, score: best.score, reason: "logo area too bright to measure" };
  let a = median(per);
  // Two passes of a median around the consensus: scene edges push single frames off.
  a = median(per.filter((v) => Math.abs(v - a) < 0.15));
  const agreement = per.filter((v) => Math.abs(v - a) < Math.max(0.08, 0.15 * a)).length / per.length;
  if (a < 0.12) return { found: false, score: best.score, reason: "outline found but no white overlay" };
  if (agreement < 0.5) {
    // Several strengths in one clip (it was extended, or joined from others) still are whole numbers of stamps
    const whole = per.filter((v) => v > 0.2 && Math.abs(v - opacityFromStamps(Math.round(stampsFromOpacity(Math.min(v, 0.97))))) < 0.05);
    if (best.score < 0.6 || whole.length < 0.6 * per.length) return { found: false, score: best.score, reason: "opacity differs between frames" };
    a = median(whole);
  }
  let stamps = stampsFromOpacity(Math.min(a, 0.97));
  const n = Math.max(1, Math.round(stamps));
  // Known strengths are whole numbers of stamps. Snap when the measurement allows it.
  if (Math.abs(opacityFromStamps(n) - a) < (n === 1 ? 0.07 : 0.035)) stamps = n;
  return { found: true, placement: p, opacity: stamps === 1 ? STAMP : opacityFromStamps(stamps), stamps, white, score: best.score, agreement };
}

/**
 * Like detectLogo, but also finds a logo that is only in part of the clip. Give it frames in display order, spread over
 * the whole clip. Measure the strength of every frame afterwards: some may have no logo at all.
 */
export function findLogo(frames: YuvFrame[], options: DetectOptions = {}): Detection {
  const all = detectLogo(frames, options);
  if (all.found || frames.length < 16) return all;
  const third = Math.floor(frames.length / 3);
  let best: Detection = all;
  for (let i = 0; i < 3; i++) {
    // Fewer frames prove less, so ask for a clearer outline
    const part = detectLogo(frames.slice(i * third, (i + 1) * third), { ...options, minScore: 0.55, minScoreElsewhere: 0.75 });
    if (part.found && (!best.found || part.score > best.score)) best = part;
  }
  return best;
}
