import { SHAPE48, SHAPE96 } from "./maskdata.ts";

/** Opacity of one standard Gemini video stamp at the logo core. */
export const STAMP = 0.3036;
/** Effective logo luma, limited range. Measured 233.0-233.4 (235 minus the encoder's truncation bias). */
export const LOGO_Y = 233.35;
/** The same for full-range luma (255 minus the bias). */
export const LOGO_Y_FULL = 253.35;

/** One planar 4:2:0 frame. Strides are in bytes. `process` edits the planes in place. */
export interface YuvFrame {
  width: number;
  height: number;
  y: Uint8Array;
  u: Uint8Array;
  v: Uint8Array;
  strideY: number;
  strideU: number;
  strideV: number;
}

export interface Placement {
  /** Top-left corner of the logo box in luma pixels (may be fractional for rescaled video). */
  x: number;
  y: number;
  size: number;
  /** Render from the 96 px image logo instead of the measured 48 px video logo (non-48 sizes only). */
  from96?: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function decode(b64: string): Float32Array {
  const bin = atob(b64);
  const out = new Float32Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) / 255;
  return out;
}

let cache48: Float32Array | undefined;
let cache96: Float32Array | undefined;
const shape48 = () => (cache48 ??= decode(SHAPE48));
const shape96 = () => (cache96 ??= decode(SHAPE96));

const cubic = (t: number): number => {
  // Bicubic, a = -0.6 (what ffmpeg's default scaler uses).
  const a = -0.6;
  const x = Math.abs(t);
  if (x < 1) return ((a + 2) * x - (a + 3)) * x * x + 1;
  if (x < 2) return ((a * x - 5 * a) * x + 8 * a) * x - 4 * a;
  return 0;
};

/** Resampling weights for one axis: output pixels o0..o0+n-1 against an m-px source spanning [p, p+size). */
function axis(o0: number, n: number, p: number, size: number, m: number): Float32Array {
  const w = new Float32Array(n * m);
  const ratio = m / size;
  const s = Math.max(1, ratio);
  for (let i = 0; i < n; i++) {
    const c = (o0 + i + 0.5 - p) * ratio - 0.5;
    let sum = 0;
    // Normalise over the unbounded kernel, so pixels past the box fade to zero.
    for (let j = Math.floor(c - 2 * s); j <= c + 2 * s + 1; j++) {
      const k = cubic((j - c) / s);
      sum += k;
      if (j >= 0 && j < m) w[i * m + j] = k;
    }
    for (let j = 0; j < m; j++) w[i * m + j] = w[i * m + j]! / sum;
  }
  return w;
}

/** Logo shape (0..1) rendered on the integer pixel rectangle `r`. */
export function renderShape(p: Placement, r: Rect): Float32Array {
  const out = new Float32Array(r.w * r.h);
  if (p.size === 48 && Number.isInteger(p.x) && Number.isInteger(p.y)) {
    const s = shape48();
    for (let y = 0; y < 48; y++)
      for (let x = 0; x < 48; x++) {
        const ox = p.x + x - r.x;
        const oy = p.y + y - r.y;
        if (ox >= 0 && oy >= 0 && ox < r.w && oy < r.h) out[oy * r.w + ox] = s[y * 48 + x]!;
      }
    return out;
  }
  const m = p.from96 ? 96 : 48;
  const s = m === 96 ? shape96() : shape48();
  const wx = axis(r.x, r.w, p.x, p.size, m);
  const wy = axis(r.y, r.h, p.y, p.size, m);
  const tmp = new Float32Array(m * r.w);
  for (let j = 0; j < m; j++)
    for (let x = 0; x < r.w; x++) {
      let a = 0;
      for (let i = 0; i < m; i++) a += wx[x * m + i]! * s[j * m + i]!;
      tmp[j * r.w + x] = a;
    }
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) {
      let a = 0;
      for (let j = 0; j < m; j++) a += wy[y * m + j]! * tmp[j * r.w + x]!;
      out[y * r.w + x] = a < 0.004 ? 0 : a > 0.996 ? 1 : a;
    }
  return out;
}

/** Opacity after `stamps` standard stamps on top of each other: 1 - (1 - 0.3036 * shape) ^ stamps. */
export function stackAlpha(shape: Float32Array, stamps: number): Float32Array {
  const out = new Float32Array(shape.length);
  for (let i = 0; i < out.length; i++) out[i] = 1 - Math.pow(1 - STAMP * shape[i]!, stamps);
  return out;
}

export const stampsFromOpacity = (core: number): number => Math.log(1 - core) / Math.log(1 - STAMP);
export const opacityFromStamps = (n: number): number => 1 - Math.pow(1 - STAMP, n);

/** 2x2 average, for the chroma planes. */
export function halve(a: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array((w >> 1) * (h >> 1));
  for (let y = 0; y < h >> 1; y++)
    for (let x = 0; x < w >> 1; x++) {
      const i = 2 * y * w + 2 * x;
      out[y * (w >> 1) + x] = (a[i]! + a[i + 1]! + a[i + w]! + a[i + w + 1]!) / 4;
    }
  return out;
}
