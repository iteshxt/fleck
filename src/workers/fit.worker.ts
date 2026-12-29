import { enlarge, stripTops, type Strip } from '../engine/enlarge/enlarge.ts';
import type { EnlargeRequest } from './enlarge.worker';
import { cropFor, partFor, squeeze, targetSize, type Area, type Format, type Shape, type Size } from '../lib/fit.ts';

export interface Settings { format: Format; shape: Shape; most: number | null; background: string }
export type FitRequest =
  | { type: 'open'; id: number; file: Blob; maxPixels: number }
  | { type: 'make'; id: number; ticket: number; file: Blob; crop: Area | null; settings: Settings };
export interface FitResult extends Size { blob: Blob; quality: number | null; shrunk: boolean }
export type FitResponse =
  | { type: 'hello'; webp: boolean }
  | { type: 'enlarging'; ticket: number; done: number }
  | ({ type: 'opened'; id: number; clear: boolean } & Size)
  | { type: 'failed'; id: number; ticket?: number; why: 'unreadable' | 'too-large' | 'too-tight' | 'failed' }
  | { type: 'made'; id: number; ticket: number; result: FitResult };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: FitResponse) => scope.postMessage(m);

/** The last picture stays open, so changing a setting does not decode it again. */
let open: { id: number; bitmap: ImageBitmap } | null = null;
let maxPixels = Infinity;
/** The newest request. Older ones stop at their next step. */
let newest = 0;

async function decode(id: number, file: Blob): Promise<ImageBitmap> {
  if (open?.id === id) return open.bitmap;
  const bitmap = await createImageBitmap(file, { premultiplyAlpha: 'none' });
  open?.bitmap.close();
  open = { id, bitmap };
  return bitmap;
}

const context = (w: number, h: number) => {
  const ctx = new OffscreenCanvas(w, h).getContext('2d');
  if (!ctx) throw new Error('No canvas');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
};

/** Draws the wanted part at the new size. Big steps down go by halves, which keeps fine lines from breaking up. */
function draw(bitmap: ImageBitmap | OffscreenCanvas, target: Size, background: string | null, part: Area = cropFor(bitmap, target)): OffscreenCanvas {
  let from: ImageBitmap | OffscreenCanvas = bitmap;
  let { x, y, width, height } = part;
  while (width > target.width * 2 && height > target.height * 2) {
    const w = Math.round(width / 2);
    const h = Math.round(height / 2);
    const half = context(w, h);
    half.drawImage(from, x, y, width, height, 0, 0, w, h);
    from = half.canvas;
    x = 0;
    y = 0;
    width = w;
    height = h;
  }
  const ctx = context(target.width, target.height);
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, target.width, target.height);
  }
  ctx.drawImage(from, x, y, width, height, 0, 0, target.width, target.height);
  return ctx.canvas;
}

/** Whether anything in the picture is see-through. A small copy is enough to tell. */
function isClear(bitmap: ImageBitmap): boolean {
  const k = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height));
  const ctx = context(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
  ctx.drawImage(bitmap, 0, 0, ctx.canvas.width, ctx.canvas.height);
  const { data } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 250) return true;
  return false;
}

class Outdated extends Error {}

/** Lets newer messages in, and stops when one has replaced this request. */
async function pause(ticket: number) {
  await new Promise((r) => setTimeout(r));
  if (newest !== ticket) throw new Outdated();
}

const WORTH_SHARING = 2e6;
const MOST_LANES = 4;

/** Splits the strips over several workers. */
function share(request: Omit<EnlargeRequest, 'tops'>, lanes: number, put: (s: Strip) => void, ticket: number): Promise<void> {
  const tops = stripTops(request.height);
  const crew = Array.from({ length: Math.min(lanes, tops.length) }, () => new Worker(new URL('./enlarge.worker.ts', import.meta.url), { type: 'module' }));
  let left = tops.length;
  return new Promise<void>((resolve, reject) => {
    crew.forEach((w, k) => {
      w.onerror = () => reject(new Error('Enlarging failed'));
      w.onmessage = ({ data }: MessageEvent<Strip>) => {
        if (newest !== ticket) return reject(new Outdated());
        put(data);
        if (--left === 0) resolve();
      };
      w.postMessage({ ...request, tops: tops.filter((_, i) => i % crew.length === k) } satisfies EnlargeRequest);
    });
  }).finally(() => crew.forEach((w) => w.terminate()));
}

/** The last enlarged picture, because another format or file size needs the same pixels. */
let large: { key: string; canvas: OffscreenCanvas } | null = null;

async function enlarged(id: number, bitmap: ImageBitmap, area: Area, target: Size, background: string | null, ticket: number): Promise<OffscreenCanvas> {
  const key = [id, area.x, area.y, area.width, area.height, target.width, target.height, background].join();
  if (large?.key === key) return large.canvas;
  large = null;
  const source = context(bitmap.width, bitmap.height);
  source.drawImage(bitmap, 0, 0);
  const pixels = source.getImageData(0, 0, bitmap.width, bitmap.height);
  const ctx = context(target.width, target.height);
  let rows = 0;
  const put = (strip: Strip) => {
    ctx.putImageData(new ImageData(strip.data, target.width, strip.height), 0, strip.y);
    rows += strip.height;
    post({ type: 'enlarging', ticket, done: rows / target.height });
  };
  const lanes = target.width * target.height < WORTH_SHARING ? 1 : Math.min(MOST_LANES, Math.max(1, navigator.hardwareConcurrency - 1));
  if (lanes === 1) {
    for (const strip of enlarge(pixels, area, target.width, target.height)) {
      put(strip);
      await pause(ticket);
    }
  } else await share({ source: { data: pixels.data, width: pixels.width, height: pixels.height }, area, ...target }, lanes, put, ticket);
  if (background) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, target.width, target.height);
  }
  large = { key, canvas: ctx.canvas };
  return ctx.canvas;
}

async function handle(m: FitRequest) {
  try {
    if (m.type === 'open') {
      maxPixels = m.maxPixels;
      const bitmap = await decode(m.id, m.file).catch(() => null);
      if (!bitmap) return post({ type: 'failed', id: m.id, why: 'unreadable' });
      const { width, height } = bitmap;
      if (width * height > m.maxPixels) return post({ type: 'failed', id: m.id, why: 'too-large' });
      return post({ type: 'opened', id: m.id, width, height, clear: isClear(bitmap) });
    }
    if (newest !== m.ticket) return;
    const { settings } = m;
    const bitmap = await decode(m.id, m.file);
    const kept = m.crop ?? bitmap;
    const target = targetSize(kept, settings.shape);
    if (target.width * target.height > maxPixels * 1.01) return post({ type: 'failed', id: m.id, ticket: m.ticket, why: 'too-large' });
    const background = settings.format === 'jpeg' && isClear(bitmap) ? settings.background : null;
    const area = partFor(bitmap, m.crop, target);
    const base = target.width > area.width || target.height > area.height ? await enlarged(m.id, bitmap, area, target, background, m.ticket) : bitmap;
    let drawn: { width: number; height: number; canvas: OffscreenCanvas } | null = null;
    const encode = async (size: Size, quality: number) => {
      await pause(m.ticket);
      if (drawn?.width !== size.width || drawn.height !== size.height) {
        const same = base !== bitmap && size.width === target.width && size.height === target.height;
        drawn = { ...size, canvas: same ? (base as OffscreenCanvas) : draw(base, size, background, base === bitmap ? area : undefined) };
      }
      return drawn.canvas.convertToBlob({ type: `image/${settings.format}`, quality });
    };
    const lossy = settings.format !== 'png';
    const { size } = m.file;
    // Saving a JPG as a JPG again must not make it heavier than it was
    const again = lossy && m.file.type === `image/${settings.format}` && target.width <= kept.width && target.height <= kept.height && size < (settings.most ?? Infinity);
    let made = again ? await squeeze(encode, target, size, lossy) : null;
    if (!made || made.shrunk) made = await squeeze(encode, target, settings.most, lossy);
    if (!made) return post({ type: 'failed', id: m.id, ticket: m.ticket, why: 'too-tight' });
    post({ type: 'made', id: m.id, ticket: m.ticket, result: { blob: made.file, width: made.width, height: made.height, quality: made.quality, shrunk: made.shrunk } });
  } catch (e) {
    if (!(e instanceof Outdated)) post({ type: 'failed', id: m.id, ticket: m.type === 'make' ? m.ticket : undefined, why: 'failed' });
  }
}

/** One thing at a time. Only one picture is kept open, so opening the next would pull it away from the one being made. */
let line = Promise.resolve();
scope.onmessage = ({ data: m }: MessageEvent<FitRequest>) => {
  // Known at once, so that whatever is outdated makes room
  if (m.type === 'make') newest = m.ticket;
  line = line.then(() => handle(m));
};

// A browser that can't write WebP quietly hands back a PNG
void context(1, 1).canvas.convertToBlob({ type: 'image/webp' }).catch(() => null).then((b) => post({ type: 'hello', webp: b?.type === 'image/webp' }));
