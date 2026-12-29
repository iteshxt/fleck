// The sums behind the image tool. No DOM, so it runs in the worker, on the page and in tests.
export type Format = 'jpeg' | 'png' | 'webp';
export interface Size { width: number; height: number }
/** A part of a picture, in its pixels. */
export interface Area extends Size { x: number; y: number }

/** What the visitor asked for. It is applied to every picture, whatever its own size. */
export type Shape =
  | { kind: 'percent'; value: number }
  | { kind: 'width'; px: number }
  | { kind: 'height'; px: number }
  | { kind: 'exact'; width: number; height: number };

export const LONGEST = 12_000;
const side = (v: number) => Math.min(LONGEST, Math.max(1, Math.round(v)));

export function targetSize(own: Size, shape: Shape): Size {
  switch (shape.kind) {
    case 'percent': return { width: side((own.width * shape.value) / 100), height: side((own.height * shape.value) / 100) };
    case 'width': return { width: side(shape.px), height: side((shape.px * own.height) / own.width) };
    case 'height': return { width: side((shape.px * own.width) / own.height), height: side(shape.px) };
    case 'exact': return { width: side(shape.width), height: side(shape.height) };
  }
}

/** How many times larger a picture can get on a device that handles this many pixels. */
export const mostTimes = (own: Size, pixels: number): number => Math.max(1, Math.min(LONGEST / own.width, LONGEST / own.height, Math.sqrt(pixels / (own.width * own.height))));

/** The middle part of the picture that has the shape of the target. Pictures are cropped, never stretched. */
export function cropFor(own: Size, target: Size): Area {
  const wanted = target.width / target.height;
  // Rounding to whole pixels must not shave off a sliver
  if (Math.abs(own.width / wanted - own.height) < 1 || Math.abs(own.height * wanted - own.width) < 1) return { x: 0, y: 0, width: own.width, height: own.height };
  const width = Math.min(own.width, own.height * wanted);
  const height = Math.min(own.height, own.width / wanted);
  return { x: (own.width - width) / 2, y: (own.height - height) / 2, width, height };
}

/** The part of a picture that ends up in the target, when only `crop` of it is kept. */
export function partFor(own: Size, crop: Area | null, target: Size): Area {
  const part = cropFor(crop ?? own, target);
  return crop ? { ...part, x: part.x + crop.x, y: part.y + crop.y } : part;
}

/** The largest part with these proportions, from the middle. Null when that is the whole picture. */
export function centred(own: Size, ratio: number): Area | null {
  const width = Math.min(own.width, Math.round(own.height * ratio));
  const height = Math.min(own.height, Math.round(own.width / ratio));
  if (width === own.width && height === own.height) return null;
  return { x: Math.floor((own.width - width) / 2), y: Math.floor((own.height - height) / 2), width, height };
}

export type Edge = 'left' | 'right' | 'top' | 'bottom';
const LEAST = 16;

/** Moves the named edges of an area by so many pixels, within the picture. The other edges stay where they are. */
export function moveEdges(area: Area, edges: readonly Edge[], dx: number, dy: number, own: Size): Area {
  const clamp = (v: number, low: number, high: number) => Math.round(Math.max(low, Math.min(high, v)));
  let [left, top, right, bottom] = [area.x, area.y, area.x + area.width, area.y + area.height];
  const [w, h] = [Math.min(LEAST, own.width), Math.min(LEAST, own.height)];
  if (edges.includes('left')) left = clamp(left + dx, 0, right - w);
  if (edges.includes('right')) right = clamp(right + dx, left + w, own.width);
  if (edges.includes('top')) top = clamp(top + dy, 0, bottom - h);
  if (edges.includes('bottom')) bottom = clamp(bottom + dy, top + h, own.height);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export const BEST = 0.92;
/** Below this, a smaller picture looks better than a rougher one. */
const ROUGHEST = 0.45;

export interface Made<T> extends Size { file: T; quality: number | null; shrunk: boolean }

/**
 * Finds the best version that stays within `most` bytes: first by quality, and only when that is not enough by pixels.
 * Null when even a tiny picture is too heavy.
 */
export async function squeeze<T extends { size: number }>(encode: (size: Size, quality: number) => Promise<T>, size: Size, most: number | null, lossy: boolean): Promise<Made<T> | null> {
  const made = (file: T, at: Size, quality: number): Made<T> => ({ file, ...at, quality: lossy ? quality : null, shrunk: at.width !== size.width || at.height !== size.height });
  const search = async (at: Size, low: number, first: T): Promise<Made<T>> => {
    let best = made(first, at, low);
    let from = low;
    let to = BEST;
    for (let i = 0; i < 6; i++) {
      const q = (from + to) / 2;
      const file = await encode(at, q);
      if (file.size <= most!) {
        best = made(file, at, q);
        from = q;
      } else to = q;
    }
    return best;
  };

  const full = await encode(size, BEST);
  if (most === null || full.size <= most) return made(full, size, BEST);
  let last = full;
  if (lossy) {
    last = await encode(size, ROUGHEST);
    if (last.size <= most) return search(size, ROUGHEST, last);
  }
  let at = size;
  for (let i = 0; i < 12 && (at.width > 8 || at.height > 8); i++) {
    const k = Math.min(0.95, Math.sqrt(most / last.size) * 0.98);
    at = { width: side(at.width * k), height: side(at.height * k) };
    last = await encode(at, ROUGHEST + 0.15);
    if (last.size <= most) return lossy ? search(at, ROUGHEST + 0.15, last) : made(last, at, BEST);
  }
  return null;
}

/** 1 KB is 1000 bytes here, so a result is within the limit however a form counts. */
export function sayBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 999_500) return `${bytes < 9950 ? (bytes / 1000).toFixed(1) : Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1e6).toFixed(bytes < 9.95e6 ? 1 : 0)} MB`;
}

/**
 * A catch, like the click of a dial. Within `hold` of a stop the value stays on it. From there to `reach` it moves
 * slower and catches up, so nothing jumps and every value can still be reached.
 */
export function detent(value: number, stops: readonly number[], hold: number, reach: number): number {
  for (const stop of stops) {
    const off = Math.abs(value - stop);
    if (off <= hold) return stop;
    if (off < reach) return stop + (Math.sign(value - stop) * (off - hold) * reach) / (reach - hold);
  }
  return value;
}

/** Distance between numbers on a ruler: 1, 2 or 5 times a power of ten, at least `room` screen pixels apart. */
export function rulerStep(scale: number, room: number): number {
  const least = room / scale;
  const ten = 10 ** Math.floor(Math.log10(least));
  return ten * ([1, 2, 5, 10].find((k) => k * ten >= least) ?? 10);
}

// The file size ruler runs from 10 KB to 10 MB, every factor of ten equally long
export const toRule = (bytes: number) => Math.min(1, Math.max(0, (Math.log10(bytes) - 4) / 3));
export function fromRule(at: number): number {
  const bytes = 10 ** (4 + 3 * at);
  const round = 10 ** (Math.floor(Math.log10(bytes)) - 1);
  return Math.round(bytes / round) * round;
}
