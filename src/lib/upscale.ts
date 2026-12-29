// State of the AI upscaler. One picture at a time; components subscribe to it.
import type { Times, UpscaleRequest, UpscaleResponse } from '../workers/upscale.worker';
import { getLimits, isHandheld } from './limits';

export type UpscaleProblem = Extract<UpscaleResponse, { type: 'failed' }>['why'] | 'too-big-file' | 'stopped';
type Step = Extract<UpscaleResponse, { type: 'step' }>;
export interface UpscaleState {
  id: number;
  file: File | null;
  url: string | null;
  width: number;
  height: number;
  /** Parts of the picture are see-through */
  clear: boolean;
  /** Opened, and nothing happens until begin() */
  waiting: boolean;
  step: Step['step'] | null;
  by: Step['by'];
  done: number;
  /** Milliseconds, once it can be told */
  left: number | null;
  pieces: { x: number; y: number; width: number; height: number }[];
  /** The result at its largest, and where to look at it */
  big: ImageBitmap | null;
  spot: { x: number; y: number };
  /** How large the largest is */
  most: Times;
  times: Times;
  format: 'image/png' | 'image/jpeg';
  problem: UpscaleProblem | null;
  notice: string | null;
}

const START: UpscaleState = { id: 0, file: null, url: null, width: 0, height: 0, clear: false, waiting: false, step: null, by: null, done: 0, left: null, pieces: [], big: null, spot: { x: 0.5, y: 0.5 }, most: 4, times: 4, format: 'image/png', problem: null, notice: null };

let state = START;
let worker: Worker | null = null;
let nextId = 1;
let began = 0;
const listeners = new Set<() => void>();

function set(part: Partial<UpscaleState>) {
  state = { ...state, ...part };
  listeners.forEach((l) => l());
}
const send = (m: UpscaleRequest) => getWorker().postMessage(m);

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../workers/upscale.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data: m }: MessageEvent<UpscaleResponse>) => {
    if (m.id !== state.id || state.problem) return m.type === 'done' ? m.big.close() : undefined;
    if (m.type === 'opened') set({ width: m.width, height: m.height, clear: m.clear, most: m.times, times: state.times > m.times ? m.times : state.times, format: m.clear || state.file?.type !== 'image/jpeg' ? 'image/png' : 'image/jpeg' });
    else if (m.type === 'step') {
      if (m.step === 'drawing' && m.done === 0) {
        began = performance.now();
        // The processor may have to start over after the graphics chip gave up
        set({ pieces: [] });
      }
      const spent = performance.now() - began;
      set({ step: m.step, by: m.by, done: m.done, left: m.step === 'drawing' && m.done > 0 && spent > 700 ? (spent / m.done) * (1 - m.done) : null });
    } else if (m.type === 'piece') set({ pieces: [...state.pieces, { x: m.x, y: m.y, width: m.width, height: m.height }] });
    else if (m.type === 'done') set({ big: m.big, spot: m.spot, step: null });
    else set({ problem: m.why, step: null, width: m.width ?? state.width, height: m.height ?? state.height });
  };
  worker.onerror = () => {
    end();
    set({ problem: 'failed', step: null });
  };
  return worker;
}
function end() {
  worker?.terminate();
  worker = null;
}

/** The largest picture this device takes, in pixels, and the largest it gives. */
export const upscaleLimits = () => (isHandheld() ? { most: 2e6, mostOut: 16e6 } : { most: 4.2e6, mostOut: 40e6 });

export const upscale = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  getSnapshot: () => state,
  getServerSnapshot: () => START,

  /** Opens the first picture. With `start` the work begins as soon as it is open. */
  add(files: readonly File[], start = false) {
    const file = files.find((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|hei[cf])$/i.test(f.name));
    if (!file) return files.length ? set({ notice: 'This works with pictures, such as JPG, PNG and WebP.' }) : undefined;
    upscale.clear();
    const id = nextId++;
    const url = URL.createObjectURL(file);
    set({ id, file, url, notice: files.length > 1 ? `One at a time here, so only ${file.name} was opened.` : null });
    if (file.size > getLimits().imageBytes) return set({ problem: 'too-big-file' });
    const img = new Image();
    img.src = url;
    void img.decode().then(() => {
      if (id !== state.id) return;
      const [width, height] = [img.naturalWidth, img.naturalHeight];
      const { most, mostOut } = upscaleLimits();
      if (width * height > most) return set({ width, height, problem: 'large-already' });
      const times: Times = width * height * 16 <= mostOut ? 4 : 2;
      set({ width, height, most: times, times, waiting: true });
      if (start) upscale.begin();
    }, () => id === state.id && set({ problem: 'unreadable' }));
  },
  begin() {
    if (!state.file || !state.waiting) return;
    set({ waiting: false, step: 'loading', done: 0 });
    send({ type: 'start', id: state.id, file: state.file, ...upscaleLimits() });
  },
  /** The page is open, so a picture is likely to follow. */
  warm: () => send({ type: 'warm' }),
  setTimes: (times: Times) => set({ times }),
  setFormat: (format: UpscaleState['format']) => set({ format }),
  stop() {
    end();
    set({ step: null, problem: 'stopped' });
  },
  again() {
    if (state.file) upscale.add([state.file], true);
  },
  clear() {
    // A piece that has begun can't be called back, so the worker goes with it
    if (state.step) end();
    if (state.url) URL.revokeObjectURL(state.url);
    state.big?.close();
    set(START);
  },
};

/** The finished picture at the chosen size, as a file. */
export async function saveUpscaled(s: UpscaleState): Promise<Blob> {
  const ctx = new OffscreenCanvas(s.width * s.times, s.height * s.times).getContext('2d')!;
  if (s.format === 'image/jpeg') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(s.big!, 0, 0, ctx.canvas.width, ctx.canvas.height);
  return ctx.canvas.convertToBlob({ type: s.format, quality: 0.93 });
}
