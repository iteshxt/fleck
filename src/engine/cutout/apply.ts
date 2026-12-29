// Puts a mask on a picture at its full size, with clean colours along the edge.
import { guide, resizePlane, type Plane } from './refine.ts';

export interface Picture { data: Uint8ClampedArray; width: number; height: number }

/** The filter leaves a thin haze around the subject. This takes it off and keeps the slope of a real edge. */
function crisp(a: number): number {
  const t = Math.max(0, Math.min(1, (a - 0.2) / 0.68));
  return t * t * (2.4 - 1.4 * t);
}

/** Shrinks by averaging, for the working copy. */
export function shrink(src: Picture, width: number, height: number): Picture {
  if (width === src.width && height === src.height) return src;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor((y * src.height) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * src.height) / height));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor((x * src.width) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * src.width) / width));
      let [r, g, b, n] = [0, 0, 0, 0];
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
        const p = (j * src.width + i) * 4;
        r += src.data[p]!;
        g += src.data[p + 1]!;
        b += src.data[p + 2]!;
        n++;
      }
      const o = (y * width + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = 255;
    }
  }
  return { data: out, width, height };
}

/** Writes the mask into the picture's alpha, in place. `work` is the longest side of the working copy. */
export function applyMask(picture: Picture, mask: Plane, work: number): void {
  const { data, width, height } = picture;
  const k = Math.min(1, work / Math.max(width, height));
  const w = Math.max(1, Math.round(width * k));
  const h = Math.max(1, Math.round(height * k));
  const small = shrink(picture, w, h);
  const radius = Math.max(3, Math.round(Math.max(w, h) / 110));
  const line = guide(small.data, w, h, mask, radius, 1e-4);

  // Colours of the subject near its edge, so that what shone through can be replaced
  const inside = new Float32Array(w * h);
  const m = resizePlane(mask, w, h);
  const alphaAt = (i: number, r: number, g: number, b: number) => crisp(line.r[i]! * r + line.g[i]! * g + line.b[i]! * b + line.c[i]!);
  for (let i = 0; i < w * h; i++) {
    const a = alphaAt(i, small.data[i * 4]! / 255, small.data[i * 4 + 1]! / 255, small.data[i * 4 + 2]! / 255);
    inside[i] = Math.min(a, m[i]!) > 0.94 ? 1 : 0;
  }
  const near = spread(small, inside, Math.max(4, radius));

  const sx = w / width;
  const sy = h / height;
  for (let y = 0; y < height; y++) {
    const v = Math.max(0, Math.min(h - 1, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(v);
    const y1 = Math.min(h - 1, y0 + 1);
    const fy = v - y0;
    for (let x = 0; x < width; x++) {
      const u = Math.max(0, Math.min(w - 1, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(u);
      const x1 = Math.min(w - 1, x0 + 1);
      const fx = u - x0;
      const [p, q, r, s] = [y0 * w + x0, y0 * w + x1, y1 * w + x0, y1 * w + x1];
      const [wp, wq, wr, ws] = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
      const mix = (c: Float32Array) => c[p]! * wp + c[q]! * wq + c[r]! * wr + c[s]! * ws;
      const o = (y * width + x) * 4;
      const a = crisp(mix(line.r) * (data[o]! / 255) + mix(line.g) * (data[o + 1]! / 255) + mix(line.b) * (data[o + 2]! / 255) + mix(line.c));
      if (a > 0.01 && a < 0.97) {
        const i = fx < 0.5 ? (fy < 0.5 ? p : r) : fy < 0.5 ? q : s;
        const sure = near.weight[i]!;
        const t = (1 - a) * Math.min(1, sure * 6);
        for (let c = 0; c < 3; c++) data[o + c] = data[o + c]! * (1 - t) + near.colour[i * 3 + c]! * t;
      }
      data[o + 3] = data[o + 3]! * a;
    }
  }
}

/** Mean colour of the sure pixels around each place. */
function spread(src: Picture, sure: Float32Array, radius: number): { colour: Float32Array; weight: Float32Array } {
  const { width: w, height: h, data } = src;
  const planes = [0, 1, 2, 3].map((c) => {
    const p = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) p[i] = sure[i]! * (c < 3 ? data[i * 4 + c]! : 1);
    return blur(blur(p, w, h, radius, 1, w), w, h, radius, w, h);
  }) as [Float32Array, Float32Array, Float32Array, Float32Array];
  const colour = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) colour[i * 3 + c] = planes[3][i]! > 1e-4 ? planes[c]![i]! / planes[3][i]! : data[i * 4 + c]!;
  return { colour, weight: planes[3] };
}

/** Box blur along one direction: `step` 1 goes across, the row length goes down. */
function blur(src: Float32Array, w: number, h: number, r: number, step: number, length: number): Float32Array {
  const out = new Float32Array(src.length);
  const lines = step === 1 ? h : w;
  const jump = step === 1 ? w : 1;
  for (let l = 0; l < lines; l++) {
    const base = l * jump;
    let sum = 0;
    for (let i = 0; i <= Math.min(r, length - 1); i++) sum += src[base + i * step]!;
    for (let i = 0; i < length; i++) {
      out[base + i * step] = sum / (Math.min(length - 1, i + r) - Math.max(0, i - r) + 1);
      if (i + r + 1 < length) sum += src[base + (i + r + 1) * step]!;
      if (i - r >= 0) sum -= src[base + (i - r) * step]!;
    }
  }
  return out;
}
