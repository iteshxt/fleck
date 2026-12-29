import type * as Ort from 'onnxruntime-web';
import { onGl } from '../engine/upscale/gl.ts';
import { onGpu, type Gpu, type Upscaler } from '../engine/upscale/gpu.ts';
import { readNetwork, SCALE, type Layer } from '../engine/upscale/network.ts';
import { toOnnx } from '../engine/upscale/onnx.ts';
import { busiest, cutUp, fillClear, finish, holdColours, takeOut, type Piece } from '../engine/upscale/pieces.ts';
import { getFiles } from '../lib/model-files.ts';
import { startRuntime } from './runtime.ts';

export type Times = 2 | 4;
export type UpscaleRequest =
  /** Get everything ready before anyone asks for it */
  | { type: 'warm' }
  | { type: 'start'; id: number; file: File; most: number; mostOut: number };
export type UpscaleResponse =
  | { type: 'opened'; id: number; width: number; height: number; clear: boolean; times: Times; by: 'graphics' | 'processor' | null }
  | { type: 'step'; id: number; step: 'loading' | 'drawing'; done: number; by: 'graphics' | 'processor' | null }
  /** A part of the picture that is finished, from 0 to 1 */
  | { type: 'piece'; id: number; x: number; y: number; width: number; height: number }
  | { type: 'done'; id: number; big: ImageBitmap; spot: { x: number; y: number } }
  | { type: 'failed'; id: number; why: 'unreadable' | 'large-already' | 'no-model' | 'failed'; width?: number; height?: number };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: UpscaleResponse, give: Transferable[] = []) => scope.postMessage(m, give);
class NoModel extends Error {}

interface Ready { by: 'graphics' | 'processor'; side: number; run: Upscaler['run']; way?: unknown }
let network: Layer[] | null = null;
let ready: Promise<Ready> | null = null;
/** Ways that failed and are not tried again */
const given = new Set<unknown>();
let tellers: ((done: number) => void)[] = [];

const SIDE = 320;

/** The graphics chip through WebGPU. */
async function webGpu(net: Layer[]): Promise<Upscaler['run'] | null> {
  const gpu = (navigator as unknown as { gpu?: { requestAdapter(o: object): Promise<{ info?: { isFallbackAdapter?: boolean }; isFallbackAdapter?: boolean; requestDevice(): Promise<Gpu> } | null> } }).gpu;
  const chip = await gpu?.requestAdapter({ powerPreference: 'high-performance' });
  // Without a real chip some browsers imitate one, which is slower than the processor's own way
  if (!chip || chip.isFallbackAdapter || chip.info?.isFallbackAdapter) return null;
  const device = await chip.requestDevice();
  const made = await onGpu(device, net, SIDE * SIDE);
  const lost = device.lost.then(() => {
    throw new Error('The graphics chip went away');
  });
  lost.catch(() => {});
  return (...a) => Promise.race([made.run(...a), lost]);
}

/** The same chip through WebGL, for browsers and computers where WebGPU isn't there. */
async function webGl(net: Layer[]): Promise<Upscaler['run'] | null> {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2', { powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  // Some browsers imitate a chip here too and don't say so when asked. The driver's name tells most of them
  const driver = gl.getExtension('WEBGL_debug_renderer_info');
  if (/swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(driver ? driver.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) return null;
  const { run } = onGl(gl, net, SIDE);
  // The rest are found by their speed. The processor needs about 0.3 s for a piece this small, a real chip 0.03 s
  const small = new Uint8Array(96 * 96 * 4).fill(128);
  await run(small, 96, 96);
  const from = performance.now();
  await run(small, 96, 96);
  const took = performance.now() - from;
  if (took > 250) throw new Error(`Too slow, ${Math.round(took)} ms for a small piece`);
  return run;
}

async function graphics(net: Layer[]): Promise<Ready | null> {
  for (const way of [webGpu, webGl]) {
    if (given.has(way)) continue;
    const run = await way(net).catch((e) => {
      console.info(`${way.name}: ${e instanceof Error ? e.message : e}`);
      return null;
    });
    if (run) return { by: 'graphics', side: SIDE, run, way };
    given.add(way);
  }
  return null;
}

async function processor(net: Layer[], tell: (done: number) => void): Promise<Ready> {
  const [engine] = await getFiles(['engine'], tell).catch(() => {
    throw new NoModel();
  });
  // Half of what the browser counts is mostly the number of real cores, and that was fastest
  const ort: typeof Ort = await startRuntime(engine!, Math.min(6, Math.round(navigator.hardwareConcurrency / 2)));
  const session = await ort.InferenceSession.create(toOnnx(net), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  return {
    by: 'processor',
    side: SIDE,
    async run(rgba, w, h) {
      const n = w * h;
      const input = new Float32Array(3 * n);
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = rgba[i * 4 + c]! / 255;
      const answer = (await session.run({ in: new ort.Tensor('float32', input, [1, 3, h, w]) })).out!.data as Float32Array;
      const m = n * SCALE * SCALE;
      const out = new Uint8ClampedArray(m * 4);
      for (let i = 0; i < m; i++) for (let c = 0; c < 3; c++) out[i * 4 + c] = answer[c * m + i]! * 255;
      return out;
    },
  };
}

function getReady(listen: (done: number) => void = () => {}): Promise<Ready> {
  tellers.push(listen);
  const tell = (done: number) => tellers.forEach((t) => t(done));
  ready ??= (async () => {
    network ??= await getFiles(['upscale'], (done) => tell(done * 0.5)).then(([bytes]) => readNetwork(bytes!), () => {
      throw new NoModel();
    });
    return (await graphics(network)) ?? (await processor(network, (done) => tell(0.5 + done * 0.5)));
  })();
  const now = ready;
  now.then(() => (tellers = []), () => {
    if (ready === now) ready = null;
    tellers = [];
  });
  return now;
}

const context = (w: number, h: number) => {
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No canvas');
  return ctx;
};

async function start(m: Extract<UpscaleRequest, { type: 'start' }>) {
  const { id } = m;
  const bitmap = await createImageBitmap(m.file).catch(() => null);
  if (!bitmap) return post({ type: 'failed', id, why: 'unreadable' });
  const { width, height } = bitmap;
  if (width * height > m.most) {
    bitmap.close();
    return post({ type: 'failed', id, why: 'large-already', width, height });
  }
  const small = context(width, height);
  small.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = small.getImageData(0, 0, width, height);
  const clear = fillClear(data, width, height);
  const times: Times = width * height * 16 <= m.mostOut ? 4 : 2;
  post({ type: 'opened', id, width, height, clear, times, by: null });
  const spot = busiest(data, width, height);

  let tool = await getReady((done) => post({ type: 'step', id, step: 'loading', done, by: null }));
  post({ type: 'step', id, step: 'drawing', done: 0, by: tool.by });
  const big = new OffscreenCanvas(width * times, height * times).getContext('2d');
  if (!big) throw new Error('No canvas');
  let pieces = cutUp(width, height, tool.side);
  const begin = (p: Piece) => {
    const part = takeOut(data, width, p);
    const drawn = tool.run(part, p.width, p.height);
    // It is waited for further down, and a failure is met there
    drawn.catch(() => {});
    return { p, part, drawn };
  };
  let next = begin(pieces[0]!);
  for (let i = 0; i < pieces.length; i++) {
    const { p, part, drawn } = next;
    let done: Uint8ClampedArray;
    try {
      done = await drawn;
    } catch (e) {
      if (tool.by === 'processor') throw e;
      // The chip gave up, so the next way does it all again
      given.add(tool.way);
      ready = null;
      tool = await getReady((d) => post({ type: 'step', id, step: 'loading', done: d, by: null }));
      post({ type: 'step', id, step: 'drawing', done: 0, by: tool.by });
      pieces = cutUp(width, height, tool.side);
      next = begin(pieces[0]!);
      i = -1;
      continue;
    }
    // The next piece is drawn while this one is finished
    if (i + 1 < pieces.length) next = begin(pieces[i + 1]!);
    holdColours(done, part, p.width, p.height);
    const f = finish(done, part, p, times);
    big.putImageData(new ImageData(f.data as Uint8ClampedArray<ArrayBuffer>, f.width, f.height), f.x, f.y);
    post({ type: 'piece', id, x: p.keep.x / width, y: p.keep.y / height, width: p.keep.width / width, height: p.keep.height / height });
    post({ type: 'step', id, step: 'drawing', done: (i + 1) / pieces.length, by: tool.by });
  }
  const result = big.canvas.transferToImageBitmap();
  post({ type: 'done', id, big: result, spot }, [result]);
}

// Stopping ends this worker, because a piece that has begun can't be called back
scope.onmessage = ({ data: m }: MessageEvent<UpscaleRequest>) => {
  if (m.type === 'warm') return void getReady().catch(() => {});
  start(m).catch((e) => post({ type: 'failed', id: m.id, why: e instanceof NoModel || e instanceof TypeError ? 'no-model' : 'failed' }));
};
