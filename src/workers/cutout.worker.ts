import type * as Ort from 'onnxruntime-web';
import { applyMask, type Picture } from '../engine/cutout/apply.ts';
import { findScreen, removeScreen, type Rgb } from '../engine/cutout/key.ts';
import { findSubject, join, settle, SIDE, toInput, type Box } from '../engine/cutout/mask.ts';
import type { Plane } from '../engine/cutout/refine.ts';
import { getFiles, RUNTIME, unpack } from '../lib/model-files.ts';

export type How = 'subject' | 'screen';
export type Fill = { kind: 'clear' } | { kind: 'colour'; colour: string } | { kind: 'picture'; picture: ImageBitmap };
export type CutoutRequest =
  /** Start the model before anyone asks for it */
  | { type: 'warm' }
  | { type: 'stop' }
  | { type: 'open'; id: number; file: File; video: boolean; maxPixels: number; work: number }
  | { type: 'cut'; id: number; ticket: number; how: How; key: Rgb; strength: number }
  | { type: 'film'; id: number; ticket: number; file: File; key: Rgb; strength: number; fill: Fill };
export type CutoutStep = 'loading' | 'looking' | 'closer' | 'edges' | 'filming';
/** A coarse picture of what was kept, for the lines behind the page. */
export interface Outline { data: Float32Array; width: number; height: number }
export type CutoutResponse =
  | { type: 'opened'; id: number; width: number; height: number; screen: Rgb | null }
  | { type: 'step'; ticket: number; step: CutoutStep; done: number }
  | { type: 'cut'; ticket: number; colours: ImageBitmap; mask: ImageBitmap; outline: Outline }
  | { type: 'filmed'; ticket: number; blob: Blob }
  | { type: 'failed'; id: number; ticket?: number; why: 'unreadable' | 'too-large' | 'nothing' | 'no-model' | 'no-video' | 'failed' };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: CutoutResponse, give: Transferable[] = []) => scope.postMessage(m, give);

let open: { id: number; pixels: Picture; work: number; found: Plane | null } | null = null;
let newest = 0;
class Outdated extends Error {}
class NoModel extends Error {}
async function pause(ticket: number) {
  await new Promise((r) => setTimeout(r));
  if (newest !== ticket) throw new Outdated();
}

let model: Promise<{ ort: typeof Ort; session: Ort.InferenceSession }> | null = null;
/** Loads the model once, the first time it is needed. */
let tellers: ((done: number) => void)[] = [];
function getModel(listen: (done: number) => void) {
  tellers.push(listen);
  const tell = (done: number) => tellers.forEach((t) => t(done));
  model ??= (async () => {
    const files = await getFiles((done) => tell(done * 0.95)).catch(() => {
      throw new NoModel();
    });
    const ort = (await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ `${scope.location.origin}${RUNTIME}ort.wasm.min.js`)) as typeof Ort;
    ort.env.wasm.wasmPaths = { mjs: `${scope.location.origin}${RUNTIME}ort-wasm-simd-threaded.js` };
    ort.env.wasm.wasmBinary = await unpack(files.engine);
    // More cores need a page that is cut off from other sites, which the host's headers ask for
    ort.env.wasm.numThreads = scope.crossOriginIsolated ? Math.min(4, Math.max(1, navigator.hardwareConcurrency - 1)) : 1;
    const session = await ort.InferenceSession.create(files.model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    tell(1);
    return { ort, session };
  })();
  model.then(() => (tellers = []), () => {
    model = null;
    tellers = [];
  });
  return model;
}

const context = (w: number, h: number) => {
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No canvas');
  ctx.imageSmoothingQuality = 'high';
  return ctx;
};
const toBitmap = (data: Uint8ClampedArray, w: number, h: number) => createImageBitmap(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, w, h), { premultiplyAlpha: 'none' });

/** The model's view of the picture, or of a part of it. */
async function look(picture: Picture, box: Box, m: Awaited<ReturnType<typeof getModel>>): Promise<Plane> {
  const full = context(picture.width, picture.height);
  full.putImageData(new ImageData(picture.data as Uint8ClampedArray<ArrayBuffer>, picture.width, picture.height), 0, 0);
  const small = context(SIDE, SIDE);
  // Down by halves, so that fine things don't break up
  let from: OffscreenCanvas = full.canvas;
  let [x, y, w, h] = [box.x * picture.width, box.y * picture.height, box.width * picture.width, box.height * picture.height];
  while (w > SIDE * 2 && h > SIDE * 2) {
    const half = context(Math.round(w / 2), Math.round(h / 2));
    half.drawImage(from, x, y, w, h, 0, 0, half.canvas.width, half.canvas.height);
    from = half.canvas;
    [x, y, w, h] = [0, 0, from.width, from.height];
  }
  small.drawImage(from, x, y, w, h, 0, 0, SIDE, SIDE);
  const input = new m.ort.Tensor('float32', toInput(small.getImageData(0, 0, SIDE, SIDE).data), [1, 3, SIDE, SIDE]);
  const answer = await m.session.run({ [m.session.inputNames[0]!]: input });
  return { data: Float32Array.from(answer[m.session.outputNames[0]!]!.data as Float32Array), width: SIDE, height: SIDE };
}

function outlineOf(p: Picture): Outline {
  const k = 144 / Math.max(p.width, p.height);
  const w = Math.max(2, Math.round(p.width * k));
  const h = Math.max(2, Math.round(p.height * k));
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = p.data[(Math.floor(((y + 0.5) / h) * p.height) * p.width + Math.floor(((x + 0.5) / w) * p.width)) * 4 + 3]! / 255;
  return { data, width: w, height: h };
}

/** One frame that stands for the whole video. */
async function frameOf(file: File): Promise<Picture | null> {
  const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny');
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return null;
    const length = await input.computeDuration();
    const shot = await new CanvasSink(track, { poolSize: 0 }).getCanvas((await track.getFirstTimestamp()) + Math.min(1, length / 2));
    if (!shot) return null;
    const { width, height } = shot.canvas;
    const ctx = context(width, height);
    ctx.drawImage(shot.canvas, 0, 0);
    return ctx.getImageData(0, 0, width, height);
  } finally {
    input.dispose();
  }
}

async function handleOpen(m: Extract<CutoutRequest, { type: 'open' }>) {
  open = null;
  let pixels: Picture | null = null;
  if (m.video) pixels = await frameOf(m.file).catch(() => null);
  else {
    const bitmap = await createImageBitmap(m.file).catch(() => null);
    if (bitmap && bitmap.width * bitmap.height > m.maxPixels) return post({ type: 'failed', id: m.id, why: 'too-large' });
    if (bitmap) {
      const ctx = context(bitmap.width, bitmap.height);
      ctx.drawImage(bitmap, 0, 0);
      pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
      bitmap.close();
    }
  }
  if (!pixels) return post({ type: 'failed', id: m.id, why: m.video ? 'no-video' : 'unreadable' });
  open = { id: m.id, pixels, work: m.work, found: null };
  post({ type: 'opened', id: m.id, width: pixels.width, height: pixels.height, screen: findScreen(pixels.data, pixels.width, pixels.height) });
}

async function handleCut(m: Extract<CutoutRequest, { type: 'cut' }>) {
  if (newest !== m.ticket || open?.id !== m.id) return;
  const { pixels, work } = open;
  const step = (s: CutoutStep, done = 0) => post({ type: 'step', ticket: m.ticket, step: s, done });
  const picture: Picture = { data: new Uint8ClampedArray(pixels.data), width: pixels.width, height: pixels.height };
  if (m.how === 'screen') removeScreen(picture.data, m.key, m.strength);
  else {
    if (!open.found) {
      step('loading');
      const ready = await getModel((done) => newest === m.ticket && step('loading', done)).catch((e) => {
        throw e instanceof NoModel || e instanceof TypeError ? new NoModel() : e;
      });
      await pause(m.ticket);
      step('looking');
      const first = await look(pixels, { x: 0, y: 0, width: 1, height: 1 }, ready);
      const box = findSubject(first.data);
      if (!box) return post({ type: 'failed', id: m.id, ticket: m.ticket, why: 'nothing' });
      await pause(m.ticket);
      step('closer');
      open.found = settle(join(first, await look(pixels, box, ready), box));
    }
    await pause(m.ticket);
    step('edges');
    applyMask(picture, open.found, work);
  }
  await pause(m.ticket);
  const outline = outlineOf(picture);
  // Colours and mask travel apart, because a clear pixel would lose its colour and the brush may want it back
  const mask = new Uint8ClampedArray(picture.data.length);
  for (let i = 3; i < mask.length; i += 4) {
    mask[i] = picture.data[i]!;
    if (picture.data[i] === 0) picture.data.set(pixels.data.subarray(i - 3, i), i - 3);
    picture.data[i] = 255;
  }
  const [colours, shape] = await Promise.all([toBitmap(picture.data, picture.width, picture.height), toBitmap(mask, picture.width, picture.height)]);
  post({ type: 'cut', ticket: m.ticket, colours, mask: shape, outline }, [colours, shape, outline.data.buffer]);
}

async function handleFilm(m: Extract<CutoutRequest, { type: 'film' }>) {
  if (newest !== m.ticket) return;
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat } = await import('mediabunny');
  const { fill } = m;
  const clear = fill.kind === 'clear';
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(m.file) });
  try {
    const target = new BufferTarget();
    const output = new Output({ format: clear ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    let work: OffscreenCanvasRenderingContext2D | null = null;
    let page: OffscreenCanvasRenderingContext2D | null = null;
    const conversion = await Conversion.init({
      input,
      output,
      // File data such as places and devices stays behind
      tags: {},
      video: {
        codec: clear ? 'vp9' : 'avc',
        quality: QUALITY_HIGH,
        alpha: clear ? 'keep' : 'discard',
        allowTransformationMetadata: false,
        process: (sample) => {
          if (newest !== m.ticket) throw new Outdated();
          // H.264 needs even sides
          const w = sample.displayWidth & ~1;
          const h = sample.displayHeight & ~1;
          if (work?.canvas.width !== w || work.canvas.height !== h) {
            work = context(w, h);
            page = context(w, h);
          }
          work.clearRect(0, 0, w, h);
          sample.draw(work, 0, 0, sample.displayWidth, sample.displayHeight);
          const frame = work.getImageData(0, 0, w, h);
          removeScreen(frame.data, m.key, m.strength);
          work.putImageData(frame, 0, 0);
          if (clear) return work.canvas;
          paint(page!, fill, w, h);
          page!.drawImage(work.canvas, 0, 0);
          return page!.canvas;
        },
      },
    });
    if (!conversion.isValid) return post({ type: 'failed', id: m.id, ticket: m.ticket, why: 'no-video' });
    conversion.onProgress = (done) => {
      if (newest === m.ticket) post({ type: 'step', ticket: m.ticket, step: 'filming', done });
      else void conversion.cancel();
    };
    await conversion.execute();
    if (newest !== m.ticket) return;
    post({ type: 'filmed', ticket: m.ticket, blob: new Blob([target.buffer!], { type: clear ? 'video/webm' : 'video/mp4' }) });
  } catch (e) {
    if (newest === m.ticket) throw e;
  } finally {
    input.dispose();
  }
}

function paint(ctx: OffscreenCanvasRenderingContext2D, fill: Fill, w: number, h: number) {
  ctx.fillStyle = fill.kind === 'colour' ? fill.colour : '#fff';
  ctx.fillRect(0, 0, w, h);
  if (fill.kind !== 'picture') return;
  const { picture: p } = fill;
  const k = Math.max(w / p.width, h / p.height);
  ctx.drawImage(p, (w - p.width * k) / 2, (h - p.height * k) / 2, p.width * k, p.height * k);
}

let line = Promise.resolve();
scope.onmessage = ({ data: m }: MessageEvent<CutoutRequest>) => {
  if (m.type === 'warm') return void getModel(() => {}).catch(() => {});
  if (m.type === 'stop' || m.type === 'open') newest = -1;
  else newest = m.ticket;
  if (m.type === 'stop') return;
  line = line.then(async () => {
    try {
      if (m.type === 'open') await handleOpen(m);
      else if (m.type === 'cut') await handleCut(m);
      else await handleFilm(m);
    } catch (e) {
      if (!(e instanceof Outdated)) post({ type: 'failed', id: m.id, ticket: m.type === 'open' ? undefined : m.ticket, why: e instanceof NoModel ? 'no-model' : 'failed' });
    }
  });
};
