// Makes a picture larger. A plain stretch comes out soft; this one is corrected until shrinking it again gives the
// original back, which brings out the detail the file really holds. It never invents any.
export interface Raster { data: Uint8ClampedArray; width: number; height: number }
export interface Area { x: number; y: number; width: number; height: number }
export interface Strip { y: number; height: number; data: Uint8ClampedArray<ArrayBuffer> }

/** For each output pixel: where its source pixels start, and how much each one counts. */
interface Table { size: number; reach: number; from: Int32Array; weight: Float32Array }

const lanczos = (x: number) => {
  if (x === 0) return 1;
  if (Math.abs(x) >= 3) return 0;
  const p = Math.PI * x;
  return (3 * Math.sin(p) * Math.sin(p / 3)) / (p * p);
};
const cubic = (x: number) => {
  const t = Math.abs(x);
  return t < 1 ? 1.5 * t ** 3 - 2.5 * t * t + 1 : t < 2 ? -0.5 * t ** 3 + 2.5 * t * t - 4 * t + 2 : 0;
};

/** `offset` and `ratio` are in source pixels: output pixel i has its middle at offset + (i + 0.5) * ratio. */
function table(size: number, offset: number, ratio: number, kernel: (x: number) => number, radius: number): Table {
  const wide = Math.max(1, ratio);
  const reach = Math.ceil(radius * wide) * 2 + 1;
  const from = new Int32Array(size);
  const weight = new Float32Array(size * reach);
  for (let i = 0; i < size; i++) {
    const middle = offset + (i + 0.5) * ratio - 0.5;
    const first = Math.ceil(middle - radius * wide);
    from[i] = first;
    let sum = 0;
    for (let k = 0; k < reach; k++) sum += weight[i * reach + k] = kernel((first + k - middle) / wide);
    for (let k = 0; k < reach; k++) weight[i * reach + k]! /= sum;
  }
  return { size, reach, from, weight };
}

interface Plane { data: Float32Array; width: number; height: number; /** Row of the whole picture that row 0 stands for */ top: number }

/** Resamples rows [y0, y1) of the output. Pixels past an edge repeat the edge. */
function resample(src: Plane, whole: number, across: Table, down: Table, y0: number, y1: number, n: number): Plane {
  const w = across.size;
  const low = src.top;
  const high = Math.min(whole, src.top + src.height) - 1;
  // Across first, only for the rows that are needed
  const r0 = Math.max(low, Math.min(high, down.from[y0]!));
  const r1 = Math.max(low, Math.min(high, down.from[y1 - 1]! + down.reach - 1));
  const wide = new Float32Array((r1 - r0 + 1) * w * n);
  const last = src.width - 1;
  const from = src.data;
  for (let r = r0; r <= r1; r++) {
    const row = (r - src.top) * src.width * n;
    let o = (r - r0) * w * n;
    for (let i = 0; i < w; i++, o += n) {
      const start = across.from[i]!;
      const at = i * across.reach;
      for (let k = 0; k < across.reach; k++) {
        const g = across.weight[at + k]!;
        if (g === 0) continue;
        const x = start + k;
        const p = row + (x < 0 ? 0 : x > last ? last : x) * n;
        wide[o]! += g * from[p]!;
        wide[o + 1]! += g * from[p + 1]!;
        wide[o + 2]! += g * from[p + 2]!;
        if (n === 4) wide[o + 3]! += g * from[p + 3]!;
      }
    }
  }
  const line = w * n;
  const out = new Float32Array((y1 - y0) * line);
  for (let y = y0; y < y1; y++) {
    const o = (y - y0) * line;
    for (let k = 0; k < down.reach; k++) {
      const g = down.weight[y * down.reach + k]!;
      if (g === 0) continue;
      const p = (Math.max(r0, Math.min(r1, down.from[y]! + k)) - r0) * line;
      for (let i = 0; i < line; i++) out[o + i]! += g * wide[p + i]!;
    }
  }
  return { data: out, width: w, height: y1 - y0, top: y0 };
}

const ROUNDS = 2;
/** Rows worked on at a time, so a large result doesn't need all its memory twice. */
const ROWS = 192;
/** How far past its surroundings a pixel may go, as a part of their contrast. More gives pale rims along edges. */
const RIM = 0.08;

/** Where the strips of a picture start. Each can be made without the others, so several workers can share them. */
export const stripTops = (height: number): number[] => Array.from({ length: Math.ceil(height / ROWS) }, (_, i) => i * ROWS);

/** Yields the finished picture in strips. The caller can stop between two of them. */
export function* enlarge(src: Raster, area: Area, width: number, height: number, tops = stripTops(height)): Generator<Strip> {
  let clear = false;
  for (let i = 3; i < src.data.length && !clear; i += 4) clear = src.data[i]! < 255;
  const n = clear ? 4 : 3;
  const rx = area.width / width;
  const ry = area.height / height;
  const across = table(width, area.x, rx, lanczos, 3);
  const down = table(height, area.y, ry, lanczos, 3);
  // The way back, from the result to the source grid of the area
  const x0 = Math.floor(area.x);
  const y0 = Math.floor(area.y);
  const small = { width: Math.ceil(area.x + area.width) - x0, height: Math.ceil(area.y + area.height) - y0 };
  const back = { across: table(small.width, (x0 - area.x) / rx, 1 / rx, cubic, 2), down: table(small.height, (y0 - area.y) / ry, 1 / ry, cubic, 2) };
  const again = { across: table(width, area.x - x0, rx, cubic, 2), down: table(height, area.y - y0, ry, cubic, 2) };
  const correct = rx < 0.9 && ry < 0.9;
  const spare = correct ? Math.ceil(5 / ry) : 0;

  for (const top of tops) {
    const end = Math.min(height, top + ROWS);
    const a = Math.max(0, top - spare);
    const b = Math.min(height, end + spare);
    const reach = Math.ceil(3 * Math.max(1, ry)) + 4;
    const s0 = Math.max(0, Math.floor(area.y + a * ry) - reach);
    const s1 = Math.min(src.height, Math.ceil(area.y + b * ry) + reach);
    const source: Plane = { data: new Float32Array((s1 - s0) * src.width * n), width: src.width, height: s1 - s0, top: s0 };
    for (let i = s0 * src.width * 4, o = 0; o < source.data.length; i += 4, o += n) {
      const k = clear ? src.data[i + 3]! / 255 : 1;
      source.data[o] = src.data[i]! * k;
      source.data[o + 1] = src.data[i + 1]! * k;
      source.data[o + 2] = src.data[i + 2]! * k;
      if (clear) source.data[o + 3] = src.data[i + 3]!;
    }
    const out = resample(source, src.height, across, down, a, b, n);

    if (correct) {
      // Rows of the source grid that lie wholly inside this strip
      const g0 = Math.max(0, Math.floor(area.y + a * ry) - y0);
      const g1 = Math.min(small.height, Math.ceil(area.y + b * ry) - y0);
      for (let round = 0; round < ROUNDS; round++) {
        const seen = resample(out, height, back.across, back.down, g0, g1, n);
        for (let y = 0; y < seen.height; y++) {
          const from = ((y + g0 + y0 - s0) * src.width + x0) * n;
          const to = y * small.width * n;
          for (let i = 0; i < small.width * n; i++) seen.data[to + i] = source.data[from + i]! - seen.data[to + i]!;
        }
        const fix = resample(seen, small.height, again.across, again.down, a, b, n);
        for (let i = 0; i < out.data.length; i++) out.data[i]! += fix.data[i]!;
      }
    }

    const strip = new Uint8ClampedArray((end - top) * width * 4);
    const low = new Float32Array(n);
    const high = new Float32Array(n);
    for (let y = top; y < end; y++) {
      const cy = Math.max(s0, Math.min(s1 - 1, Math.floor(area.y + (y + 0.5) * ry - 0.5)));
      const rows = [Math.max(s0, cy - 1), cy, Math.min(s1 - 1, cy + 1), Math.min(s1 - 1, cy + 2)];
      let before = -9;
      for (let x = 0; x < width; x++) {
        const cx = Math.floor(area.x + (x + 0.5) * rx - 0.5);
        if (correct && cx !== before) {
          before = cx;
          low.fill(255);
          high.fill(0);
          for (const r of rows) for (let k = -1; k < 3; k++) {
            const p = ((r - s0) * src.width + Math.max(0, Math.min(src.width - 1, cx + k))) * n;
            for (let c = 0; c < n; c++) {
              const v = source.data[p + c]!;
              if (v < low[c]!) low[c] = v;
              if (v > high[c]!) high[c] = v;
            }
          }
          for (let c = 0; c < n; c++) {
            const rim = (high[c]! - low[c]!) * RIM;
            low[c]! -= rim;
            high[c]! += rim;
          }
        }
        const i = ((y - a) * width + x) * n;
        const o = ((y - top) * width + x) * 4;
        const alpha = clear ? Math.max(0, Math.min(255, out.data[i + 3]!)) : 255;
        const k = alpha > 0 ? 255 / alpha : 0;
        for (let c = 0; c < 3; c++) {
          const v = out.data[i + c]!;
          strip[o + c] = (correct ? Math.max(low[c]!, Math.min(high[c]!, v)) : v) * k;
        }
        strip[o + 3] = alpha;
      }
    }
    yield { y: top, height: end - top, data: strip };
  }
}
