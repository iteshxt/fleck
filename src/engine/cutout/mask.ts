// What goes into the model and what is made of its answer.
import type { Plane } from './refine.ts';

export const SIDE = 320;
const MEAN = [0.485, 0.456, 0.406] as const;
const SPREAD = [0.229, 0.224, 0.225] as const;

/** A 320 × 320 picture as the model wants it: colours by plane, scaled by the brightest value. */
export function toInput(rgba: Uint8ClampedArray): Float32Array {
  const n = SIDE * SIDE;
  let top = 1;
  for (let i = 0; i < n * 4; i++) if (i % 4 !== 3 && rgba[i]! > top) top = rgba[i]!;
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c]! / top - MEAN[c]!) / SPREAD[c]!;
  return out;
}

export interface Box { x: number; y: number; width: number; height: number }

/** Where the subject is, in parts of the picture (0..1), with some room around it. Null when there is hardly anything. */
export function findSubject(mask: Float32Array, side = SIDE): Box | null {
  let [x0, y0, x1, y1, sure] = [side, side, -1, -1, 0];
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    if (mask[y * side + x]! < 0.4) continue;
    sure++;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (sure < side * side * 0.002) return null;
  const mx = (x1 - x0 + 1) * 0.14 + 4;
  const my = (y1 - y0 + 1) * 0.14 + 4;
  const left = Math.max(0, x0 - mx);
  const top = Math.max(0, y0 - my);
  return { x: left / side, y: top / side, width: (Math.min(side, x1 + 1 + mx) - left) / side, height: (Math.min(side, y1 + 1 + my) - top) / side };
}

/** Puts the closer look into the first one. Where the two disagree, the surer one counts more. */
export function join(first: Plane, close: Plane, box: Box): Plane {
  const { width, height } = first;
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = ((x + 0.5) / width - box.x) / box.width;
    const v = ((y + 0.5) / height - box.y) / box.height;
    const a = first.data[y * width + x]!;
    if (u <= 0 || v <= 0 || u >= 1 || v >= 1) {
      out[y * width + x] = Math.min(a, 0.5) * 0.5;
      continue;
    }
    const cx = Math.max(0, Math.min(close.width - 1.001, u * close.width - 0.5));
    const cy = Math.max(0, Math.min(close.height - 1.001, v * close.height - 0.5));
    const [ix, iy] = [Math.floor(cx), Math.floor(cy)];
    const [fx, fy] = [cx - ix, cy - iy];
    const at = (i: number, j: number) => close.data[j * close.width + i]!;
    const b = (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
    const wa = Math.abs(a - 0.5) * 0.6 + 0.02;
    const wb = Math.abs(b - 0.5) + 0.02;
    out[y * width + x] = (a * wa + b * wb) / (wa + wb);
  }
  return { data: out, width, height };
}

/** Drops faint islands that hang on to nothing sure, and pushes the rest towards clear or solid. */
export function settle(mask: Plane): Plane {
  const { width: w, height: h, data } = mask;
  const seen = new Uint8Array(w * h);
  const out = new Float32Array(w * h);
  const queue = new Int32Array(w * h);
  let largest = 0;
  const islands: { from: Int32Array; sure: number }[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || data[s]! < 0.3) continue;
    let [head, tail, sure] = [0, 0, 0];
    queue[tail++] = s;
    seen[s] = 1;
    while (head < tail) {
      const i = queue[head++]!;
      if (data[i]! > 0.7) sure++;
      const x = i % w;
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, i >= w], [i + w, i < w * (h - 1)]] as const) {
        if (!ok || seen[j] || data[j]! < 0.3) continue;
        seen[j] = 1;
        queue[tail++] = j;
      }
    }
    islands.push({ from: queue.slice(0, tail), sure });
    largest = Math.max(largest, sure);
  }
  for (const { from, sure } of islands) {
    // Small, or mostly in doubt
    if (sure < largest * 0.03 || sure < from.length * 0.3) continue;
    for (const i of from) {
      const t = Math.max(0, Math.min(1, (data[i]! - 0.2) / 0.5));
      out[i] = t * t * (3 - 2 * t);
    }
  }
  return { data: out, width: w, height: h };
}
