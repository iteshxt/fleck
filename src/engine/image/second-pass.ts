/**
 * Second pass for lossy files. After the logo is removed, compression noise that sat around it is left behind as faint specks.
 * This calms the fine detail inside the logo box down to the level found just outside it, and leaves real detail alone:
 * the noise estimate is capped, so strong edges and textures under the logo keep their contrast.
 * Works on the RGBA result of the first pass, in place, and only inside `box`.
 */
export interface Box { x: number; y: number; width: number; height: number }

function blur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const R = Math.max(1, Math.ceil(sigma * 2.5)), k = Array.from({ length: R * 2 + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sigma * sigma)));
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (const [a, b, dx, dy] of [[src, tmp, 1, 0], [tmp, out, 0, 1]] as [Float32Array, Float32Array, number, number][])
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let j = -R; j <= R; j++) { const p = x + j * dx, q = y + j * dy; if (p < 0 || q < 0 || p >= w || q >= h) continue; s += k[j + R] * a[q * w + p]; n += k[j + R]; }
      b[y * w + x] = s / n;
    }
  return out;
}
const quantile = (v: number[], q: number) => v.sort((a, b) => a - b)[Math.floor((v.length - 1) * q)] ?? 0;

export function secondPass(px: Uint8ClampedArray, width: number, height: number, box: Box, cap = 1.5): void {
  const x0 = Math.max(0, Math.floor(box.x)), y0 = Math.max(0, Math.floor(box.y)), x1 = Math.min(width, Math.ceil(box.x + box.width)), y1 = Math.min(height, Math.ceil(box.y + box.height));
  const pad = Math.max(10, Math.round(box.width * 0.35));
  const X = Math.max(0, x0 - pad), Y = Math.max(0, y0 - pad), w = Math.min(width, x1 + pad) - X, h = Math.min(height, y1 + pad) - Y, n = w * h;
  const inside = (i: number) => { const x = X + (i % w), y = Y + ((i / w) | 0); return x >= x0 && x < x1 && y >= y0 && y < y1; };
  // Y, Cb, Cr: JPEG noise differs between brightness and colour
  const ch = [0, 1, 2].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    const o = ((Y + ((i / w) | 0)) * width + X + (i % w)) * 4, r = px[o], g = px[o + 1], b = px[o + 2], l = 0.299 * r + 0.587 * g + 0.114 * b;
    ch[0][i] = l; ch[1][i] = (b - l) * 0.564; ch[2][i] = (r - l) * 0.713;
  }
  const fixed = ch.map((v, c) => {
    let cur = v;
    for (const sigma of c ? [1, 2.5] : [0.8, 1.8]) {                         // fine specks first, then slightly larger blotches
      const base = blur(cur, w, h, sigma), d2 = cur.map((q, i) => (q - base[i]) ** 2), local = blur(d2, w, h, 2.5);
      const ring: number[] = [], box: number[] = [];
      for (let i = 0; i < n; i++) (inside(i) ? box : ring).push(local[i]);
      if (ring.length < 50) return cur;
      const usual = quantile(ring, 0.5), limit = Math.max(0, quantile(box, 0.6) - usual) * cap;
      if (limit <= 0) continue;
      cur = cur.map((q, i) => { if (!inside(i) || local[i] <= usual) return q; const noise = Math.min(local[i] - usual, limit); return base[i] + (q - base[i]) * (1 - noise / local[i]); });
    }
    return cur;
  });
  for (let i = 0; i < n; i++) if (inside(i)) {
    const o = ((Y + ((i / w) | 0)) * width + X + (i % w)) * 4, l = fixed[0][i], r = l + fixed[2][i] / 0.713, b = l + fixed[1][i] / 0.564;
    px[o] = Math.round(r); px[o + 1] = Math.round((l - 0.299 * r - 0.114 * b) / 0.587); px[o + 2] = Math.round(b);
  }
}

/**
 * Compression around the logo also speckles pixels the logo never covered. True when that halo shows on all four sides of the star
 * against calm surroundings. A lossless file has no such halo, so it is never touched.
 */
export function hasHalo(px: Uint8ClampedArray, width: number, height: number, box: Box): boolean {
  const pad = Math.max(10, Math.round(box.width * 0.35)), cx = box.x + box.width / 2, cy = box.y + box.height / 2, R = box.width / 2;
  const X = Math.max(0, Math.floor(box.x) - pad), Y = Math.max(0, Math.floor(box.y) - pad), w = Math.min(width, Math.ceil(box.x + box.width) + pad) - X, h = Math.min(height, Math.ceil(box.y + box.height) + pad) - Y;
  const l = new Float32Array(w * h);
  for (let i = 0; i < l.length; i++) { const o = ((Y + ((i / w) | 0)) * width + X + (i % w)) * 4; l[i] = 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2]; }
  const base = blur(l, w, h, 1), side: number[][] = [[], [], [], []], ring: number[] = [];
  for (let i = 0; i < l.length; i++) {
    const u = (X + (i % w) + 0.5 - cx) / R, v = (Y + ((i / w) | 0) + 0.5 - cy) / R, e = (l[i] - base[i]) ** 2, f = Math.abs(u) ** 0.6 + Math.abs(v) ** 0.6;
    if (Math.abs(u) > 1.08 || Math.abs(v) > 1.08) ring.push(e); else if (f > 1.12 && f < 1.45) side[(u > 0 ? 1 : 0) + (v > 0 ? 2 : 0)].push(e);
  }
  const mean = (a: number[]) => a.reduce((s, q) => s + q, 0) / Math.max(1, a.length), usual = mean(ring);
  return side.every((s) => s.length > 8 && mean(s) > usual * 4 + 0.15);
}
