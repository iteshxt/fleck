import { SCALE } from './network.ts';

/* A picture is worked on in pieces. Each one brings some of its surroundings along, because the network looks around
   every pixel. With 24 pixels the pieces differ by at most 2 of 255 where they meet, measured. */
export const MARGIN = 24;

export interface Piece {
  /** What the network sees */
  x: number; y: number; width: number; height: number;
  /** The part of it that is kept, measured in the whole picture */
  keep: { x: number; y: number; width: number; height: number };
}

const spans = (length: number, most: number) => {
  if (length <= most) return [{ at: 0, size: length, from: 0, to: length }];
  // As few as will do, and no larger than they have to be: what overlaps is worked out twice
  const inner = length - 2 * MARGIN;
  const n = Math.ceil(inner / (most - 2 * MARGIN));
  const step = Math.ceil(inner / n);
  const size = step + 2 * MARGIN;
  const at = (i: number) => Math.min(i * step, length - size);
  return Array.from({ length: n }, (_, i) => ({ at: at(i), size, from: i ? at(i) + MARGIN : 0, to: i < n - 1 ? at(i + 1) + MARGIN : length }));
};

/** Pieces of at most `side` by `side`, row by row. */
export function cutUp(width: number, height: number, side: number): Piece[] {
  const across = spans(width, side);
  return spans(height, side).flatMap((r) => across.map((c) => ({ x: c.at, y: r.at, width: c.size, height: r.size, keep: { x: c.from, y: r.from, width: c.to - c.from, height: r.to - r.from } })));
}

/** The pixels of one piece. */
export function takeOut(from: Uint8ClampedArray, width: number, p: Piece): Uint8ClampedArray {
  const out = new Uint8ClampedArray(p.width * p.height * 4);
  for (let y = 0; y < p.height; y++) {
    const at = ((p.y + y) * width + p.x) * 4;
    out.set(from.subarray(at, at + p.width * 4), y * p.width * 4);
  }
  return out;
}

/** The kept part of a finished piece, at 4 or 2 times the size. Clearness comes from the small picture. */
export function finish(big: Uint8ClampedArray, small: Uint8ClampedArray, p: Piece, times: 2 | 4): { data: Uint8ClampedArray; x: number; y: number; width: number; height: number } {
  const width = p.keep.width * times;
  const height = p.keep.height * times;
  const data = new Uint8ClampedArray(width * height * 4);
  const [left, top] = [(p.keep.x - p.x) * times, (p.keep.y - p.y) * times];
  const row = p.width * SCALE * 4;
  for (let y = 0; y < height; y++) {
    const to = y * width * 4;
    if (times === SCALE) {
      const from = (top + y) * row + left * 4;
      data.set(big.subarray(from, from + width * 4), to);
      continue;
    }
    const a = (top + y) * 2 * row + left * 8;
    for (let x = 0; x < width; x++) for (let c = 0; c < 4; c++) {
      const from = a + x * 8 + c;
      data[to + x * 4 + c] = (big[from]! + big[from + 4]! + big[from + row]! + big[from + row + 4]!) / 4;
    }
  }
  // The network knows nothing about clearness, so whatever it left there is replaced
  for (let n = 3; n < data.length; n += 4) data[n] = 255;
  let clear = false;
  for (let n = 3; n < small.length && !clear; n += 4) clear = small[n]! < 255;
  const across = clear ? places(p.width, times, left, width) : null;
  const down = clear ? places(p.height, times, top, height) : null;
  if (across && down) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [x0, x1, u] = [across.first[x]!, across.second[x]!, across.part[x]!];
    const [y0, y1, v] = [down.first[y]! * p.width, down.second[y]! * p.width, down.part[y]!];
    const upper = small[(y0 + x0) * 4 + 3]! * (1 - u) + small[(y0 + x1) * 4 + 3]! * u;
    data[(y * width + x) * 4 + 3] = upper * (1 - v) + (small[(y1 + x0) * 4 + 3]! * (1 - u) + small[(y1 + x1) * 4 + 3]! * u) * v;
  }
  return { data, x: p.keep.x * times, y: p.keep.y * times, width, height };
}

/** For each of `count` pixels of an enlarged row: the two small pixels it lies between, and how near the second is. */
function places(length: number, times: number, start: number, count: number) {
  const first = new Int32Array(count);
  const second = new Int32Array(count);
  const part = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const at = Math.max(0, Math.min(length - 1, (start + i + 0.5) / times - 0.5));
    first[i] = Math.floor(at);
    second[i] = Math.min(length - 1, first[i]! + 1);
    part[i] = at - first[i]!;
  }
  return { first, second, part };
}

/**
 * The network likes strong contrast and darkens some places. This moves the broad colours back to what they were and
 * leaves the new detail alone.
 */
export function holdColours(big: Uint8ClampedArray, small: Uint8ClampedArray, width: number, height: number): void {
  const row = width * SCALE;
  let off = new Float32Array(width * height * 3);
  for (let y = 0, n = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++, n++) {
    let sum = 0;
    for (let j = 0, at = (y * SCALE * row + x * SCALE) * 4 + c; j < SCALE; j++, at += row * 4) sum += big[at]! + big[at + 4]! + big[at + 8]! + big[at + 12]!;
    off[n] = small[(y * width + x) * 4 + c]! - sum / 16;
  }
  // Only what is off over several pixels. Finer than that is detail, or blocks left by an earlier save
  for (let pass = 0; pass < 2; pass++) off = soften(soften(off, width, height, false), width, height, true);
  const across = places(width, SCALE, 0, row);
  const down = places(height, SCALE, 0, height * SCALE);
  const line = new Float32Array(width * 3);
  for (let y = 0; y < height * SCALE; y++) {
    const [a, b, v] = [down.first[y]! * width * 3, down.second[y]! * width * 3, down.part[y]!];
    for (let i = 0; i < line.length; i++) line[i] = off[a + i]! * (1 - v) + off[b + i]! * v;
    for (let x = 0, to = y * row * 4; x < row; x++, to += 4) {
      const [m, n, u] = [across.first[x]! * 3, across.second[x]! * 3, across.part[x]!];
      big[to]! += line[m]! * (1 - u) + line[n]! * u;
      big[to + 1]! += line[m + 1]! * (1 - u) + line[n + 1]! * u;
      big[to + 2]! += line[m + 2]! * (1 - u) + line[n + 2]! * u;
    }
  }
}
/** The mean of five neighbours, along rows or down columns. */
function soften(from: Float32Array, width: number, height: number, columns: boolean): Float32Array<ArrayBuffer> {
  const out = new Float32Array(from.length);
  const last = (columns ? height : width) - 1;
  const step = (columns ? width : 1) * 3;
  for (let y = 0, n = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = columns ? y : x;
    const [a, b, d, e] = [Math.max(-at, -2) * step, Math.max(-at, -1) * step, Math.min(last - at, 1) * step, Math.min(last - at, 2) * step];
    for (let c = 0; c < 3; c++, n++) out[n] = (from[n + a]! + from[n + b]! + from[n]! + from[n + d]! + from[n + e]!) / 5;
  }
  return out;
}

/** Gives clear pixels the colour of their nearest neighbours, so that no dark rim is drawn around a cut-out. */
export function fillClear(data: Uint8ClampedArray, width: number, height: number): boolean {
  const known = new Uint8Array(width * height);
  let clear = false;
  for (let i = 0; i < known.length; i++) {
    if (data[i * 4 + 3]! < 255) clear = true;
    known[i] = data[i * 4 + 3]! > 8 ? 1 : 0;
  }
  if (!clear) return false;
  for (let round = 1; round <= 12; round++) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (known[i]) continue;
    let [r, g, b, n] = [0, 0, 0, 0];
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const [px, py] = [x + dx, y + dy];
      const j = py * width + px;
      if (px < 0 || py < 0 || px >= width || py >= height || !known[j] || known[j] > round) continue;
      r += data[j * 4]!;
      g += data[j * 4 + 1]!;
      b += data[j * 4 + 2]!;
      n++;
    }
    if (!n) continue;
    data.set([r / n, g / n, b / n], i * 4);
    known[i] = round + 1;
  }
  return true;
}

/** Where the most is going on, from 0 to 1 across and down: the best place to see what was drawn. */
export function busiest(data: Uint8ClampedArray, width: number, height: number): { x: number; y: number } {
  const n = 12;
  const score = new Float32Array(n * n);
  for (let y = 1; y < height; y += 2) for (let x = 1; x < width; x += 2) {
    const i = (y * width + x) * 4;
    const change = Math.abs(data[i + 1]! - data[i - 3]!) + Math.abs(data[i + 1]! - data[i + 1 - width * 4]!);
    score[Math.floor((y / height) * n) * n + Math.floor((x / width) * n)]! += Math.min(60, change);
  }
  let best = { x: 0.5, y: 0.5, value: -1 };
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    let sum = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += score[(y + j) * n + x + i]!;
    // The middle counts a lot more, because that is where the subject mostly is. Grass is busy everywhere
    const value = sum * Math.exp(-(((x + 0.5) / n - 0.5) ** 2 + ((y + 0.5) / n - 0.45) ** 2) / 0.05);
    if (value > best.value) best = { x: (x + 0.5) / n, y: (y + 0.5) / n, value };
  }
  return { x: best.x, y: best.y };
}
