/** One colour plane of the working area. */
export interface Plane {
  w: number;
  h: number;
  /** 1 for luma, 2 for chroma. */
  div: 1 | 2;
  shape: Float32Array;
  alpha: Float32Array;
  white: number;
  /** Pixels of the current frame. */
  data: Float32Array;
}

export function copyPlane(px: Uint8Array, stride: number, x: number, y: number, w: number, h: number, out: Float32Array): void {
  for (let j = 0; j < h; j++) {
    const a = (y + j) * stride + x;
    for (let i = 0; i < w; i++) out[j * w + i] = px[a + i]!;
  }
}

/** Grow a 0/1 mask by `d` pixels (diamond neighbourhood). */
export function dilate(m: Uint8Array, w: number, h: number, d: number): Uint8Array {
  let cur = m;
  for (let k = 0; k < d; k++) {
    const n = cur.slice();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!cur[i] && ((x > 0 && cur[i - 1]) || (x < w - 1 && cur[i + 1]) || (y > 0 && cur[i - w]) || (y < h - 1 && cur[i + w]))) n[i] = 1;
      }
    cur = n;
  }
  return cur;
}

/** Any logo at all / not fully logo. */
export const touched = (shape: Float32Array): Uint8Array => Uint8Array.from(shape, (s) => (s > 0.02 ? 1 : 0));
export const notFull = (shape: Float32Array): Uint8Array => Uint8Array.from(shape, (s) => (s < 0.98 ? 1 : 0));

/** Solve a symmetric positive 3x3 system in place (Gauss-Jordan). */
export function solve3(a: number[][], b: number[]): number[] {
  for (let r = 0; r < 3; r++)
    for (let q = 0; q < 3; q++) {
      if (q === r) continue;
      const m = a[q]![r]! / a[r]![r]!;
      for (let c = 0; c < 3; c++) a[q]![c]! -= m * a[r]![c]!;
      b[q]! -= m * b[r]!;
    }
  return b.map((v, r) => v / a[r]![r]!);
}
