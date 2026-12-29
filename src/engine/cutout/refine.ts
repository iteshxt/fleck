// A model sees the picture at 320 pixels, so its mask has soft, rough edges. A guided filter moves them to where the
// picture itself has edges: within a small window, the mask is explained as a straight line of the picture's colours.

/** Mean over a square window, in one pass each way. */
function mean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const across = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = 0; x <= Math.min(r, w - 1); x++) sum += src[row + x]!;
    for (let x = 0; x < w; x++) {
      const from = Math.max(0, x - r);
      const to = Math.min(w - 1, x + r);
      across[row + x] = sum / (to - from + 1);
      if (x + r + 1 < w) sum += src[row + x + r + 1]!;
      if (x - r >= 0) sum -= src[row + x - r]!;
    }
  }
  const out = new Float32Array(w * h);
  const sums = new Float64Array(w);
  for (let y = 0; y <= Math.min(r, h - 1); y++) for (let x = 0; x < w; x++) sums[x]! += across[y * w + x]!;
  for (let y = 0; y < h; y++) {
    const n = Math.min(h - 1, y + r) - Math.max(0, y - r) + 1;
    for (let x = 0; x < w; x++) out[y * w + x] = sums[x]! / n;
    if (y + r + 1 < h) for (let x = 0; x < w; x++) sums[x]! += across[(y + r + 1) * w + x]!;
    if (y - r >= 0) for (let x = 0; x < w; x++) sums[x]! -= across[(y - r) * w + x]!;
  }
  return out;
}

export interface Plane { data: Float32Array; width: number; height: number }

export function resizePlane(src: Plane, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  const fx = src.width / width;
  const fy = src.height / height;
  for (let y = 0; y < height; y++) {
    const v = Math.max(0, Math.min(src.height - 1, (y + 0.5) * fy - 0.5));
    const y0 = Math.floor(v);
    const y1 = Math.min(src.height - 1, y0 + 1);
    const b = v - y0;
    for (let x = 0; x < width; x++) {
      const u = Math.max(0, Math.min(src.width - 1, (x + 0.5) * fx - 0.5));
      const x0 = Math.floor(u);
      const x1 = Math.min(src.width - 1, x0 + 1);
      const a = u - x0;
      out[y * width + x] = (src.data[y0 * src.width + x0]! * (1 - a) + src.data[y0 * src.width + x1]! * a) * (1 - b) + (src.data[y1 * src.width + x0]! * (1 - a) + src.data[y1 * src.width + x1]! * a) * b;
    }
  }
  return out;
}

/**
 * Colour guided filter. `rgba` is the picture at a working size, `mask` 0..1 at any size.
 * Returns the straight lines (four numbers per pixel), which can be applied to the picture at its full size.
 */
export function guide(rgba: Uint8ClampedArray, width: number, height: number, mask: Plane, radius: number, eps: number): { r: Float32Array; g: Float32Array; b: Float32Array; c: Float32Array } {
  const n = width * height;
  const p = resizePlane(mask, width, height);
  const ch = [0, 1, 2].map((k) => {
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) c[i] = rgba[i * 4 + k]! / 255;
    return c;
  }) as [Float32Array, Float32Array, Float32Array];
  const times = (a: Float32Array, b: Float32Array) => {
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) o[i] = a[i]! * b[i]!;
    return mean(o, width, height, radius);
  };
  const [R, G, B] = ch;
  const mr = mean(R, width, height, radius);
  const mg = mean(G, width, height, radius);
  const mb = mean(B, width, height, radius);
  const mp = mean(p, width, height, radius);
  const [rr, rg, rb, gg, gb, bb] = [times(R, R), times(R, G), times(R, B), times(G, G), times(G, B), times(B, B)];
  const [rp, gp, bp] = [times(R, p), times(G, p), times(B, p)];
  const a = new Float32Array(n);
  const b = new Float32Array(n);
  const c = new Float32Array(n);
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y, z, q] = [mr[i]!, mg[i]!, mb[i]!, mp[i]!];
    const s11 = rr[i]! - x * x + eps;
    const s12 = rg[i]! - x * y;
    const s13 = rb[i]! - x * z;
    const s22 = gg[i]! - y * y + eps;
    const s23 = gb[i]! - y * z;
    const s33 = bb[i]! - z * z + eps;
    const c1 = rp[i]! - x * q;
    const c2 = gp[i]! - y * q;
    const c3 = bp[i]! - z * q;
    const i11 = s22 * s33 - s23 * s23;
    const i12 = s13 * s23 - s12 * s33;
    const i13 = s12 * s23 - s13 * s22;
    const det = s11 * i11 + s12 * i12 + s13 * i13;
    const i22 = s11 * s33 - s13 * s13;
    const i23 = s12 * s13 - s11 * s23;
    const i33 = s11 * s22 - s12 * s12;
    a[i] = (i11 * c1 + i12 * c2 + i13 * c3) / det;
    b[i] = (i12 * c1 + i22 * c2 + i23 * c3) / det;
    c[i] = (i13 * c1 + i23 * c2 + i33 * c3) / det;
    d[i] = q - a[i]! * x - b[i]! * y - c[i]! * z;
  }
  return { r: mean(a, width, height, radius), g: mean(b, width, height, radius), b: mean(c, width, height, radius), c: mean(d, width, height, radius) };
}
