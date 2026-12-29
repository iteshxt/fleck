// Keeps the pictures and settings of the image tool, and talks to its worker.
import type { FitRequest, FitResponse, FitResult, Settings } from '../workers/fit.worker';
import { centred, type Area, type Format, type Shape, type Size } from './fit';
import { getLimits } from './limits';

export type Problem = Extract<FitResponse, { type: 'failed' }>['why'];
export interface Item {
  id: number;
  file: File;
  url: string;
  sample: boolean;
  own: Size | null;
  /** The part that is kept, in pixels of the original. Null for all of it */
  crop: Area | null;
  /** Has see-through parts */
  clear: boolean;
  problem: Problem | null;
  result: FitResult | null;
  /** Shows the last result, or the original until there is one */
  preview: string;
}
export interface Bench {
  items: readonly Item[];
  active: number;
  settings: Settings;
  webp: boolean;
  /** The picture on the mat is being made again */
  working: boolean;
  /** How much of it is enlarged, from 0 to 1. Null when it isn't being enlarged */
  enlarging: number | null;
  /** How many of a set are ready while they are prepared for download */
  packing: number | null;
  /** Nothing asked for yet, being made because the visitor pressed the button, or ready to save */
  phase: 'open' | 'converting' | 'converted';
  notice: string | null;
}

const SAMPLE: Settings = { format: 'jpeg', shape: { kind: 'percent', value: 100 }, most: 150_000, background: '#ffffff' };
const START: Bench = { items: [], active: 0, settings: SAMPLE, webp: true, working: false, enlarging: null, packing: null, phase: 'open', notice: null };
const PAUSE = 160;

let state = START;
let worker: Worker | null = null;
let nextId = 1;
let ticket = 0;
let timer = 0;
let touched = false;
const listeners = new Set<() => void>();
const waiting = new Map<number, (r: FitResult | null) => void>();

function set(part: Partial<Bench>) {
  state = { ...state, ...part };
  listeners.forEach((l) => l());
}
const change = (id: number, part: Partial<Item>) => set({ items: state.items.map((i) => (i.id === id ? { ...i, ...part } : i)) });
const find = (id: number) => state.items.find((i) => i.id === id);
const send = (m: FitRequest) => getWorker().postMessage(m);

function forget(item: Item) {
  URL.revokeObjectURL(item.url);
  if (item.preview !== item.url) URL.revokeObjectURL(item.preview);
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../workers/fit.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data: m }: MessageEvent<FitResponse>) => {
    if (m.type === 'hello') return set({ webp: m.webp });
    if (m.type === 'enlarging') {
      if (m.ticket === ticket) set({ enlarging: m.done });
      return;
    }
    const item = find(m.id);
    if (m.type === 'opened') {
      if (!item) return;
      change(m.id, { own: { width: m.width, height: m.height }, clear: m.clear });
      if (m.id === state.active) make(0);
      return;
    }
    if (m.type === 'failed' && m.ticket === undefined) {
      if (item) change(m.id, { problem: m.why });
      return;
    }
    if (m.ticket !== ticket) return;
    const result = m.type === 'made' ? m.result : null;
    if (item) {
      if (item.preview !== item.url && result) URL.revokeObjectURL(item.preview);
      change(m.id, { result, problem: m.type === 'failed' ? m.why : null, ...(result && { preview: URL.createObjectURL(result.blob) }) });
    }
    set({ enlarging: null, ...(m.id === state.active && { working: false }) });
    waiting.get(m.ticket)?.(result);
    waiting.delete(m.ticket);
  };
  return worker;
}

/** Drops whatever is being made, so its answer is ignored. */
function outdate() {
  clearTimeout(timer);
  ticket++;
  waiting.forEach((tell) => tell(null));
  waiting.clear();
}

/** Makes the picture on the mat again, after a short pause so that dragging doesn't start hundreds of runs. */
function make(pause = PAUSE) {
  outdate();
  const item = find(state.active);
  if (!item?.own) return set({ working: false });
  if (item.result) return set({ working: false });
  set({ working: true, enlarging: null });
  timer = window.setTimeout(() => send({ type: 'make', id: item.id, ticket, file: item.file, crop: item.crop, settings: state.settings }), pause);
}

const ownFormat = (type: string): Format => (type === 'image/png' ? 'png' : type === 'image/webp' && state.webp ? 'webp' : 'jpeg');

export const bench = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  getSnapshot: () => state,
  getServerSnapshot: () => START,

  /** Until the visitor brings a picture, a sample lies on the mat. */
  add(files: File[], sample = false) {
    const pictures = files.filter((f) => f.type.startsWith('image/') || /\.(hei[cf]|avif)$/i.test(f.name));
    if (!pictures.length) {
      if (files.length) set({ notice: 'That isn’t an image. Try a JPG, PNG or WebP.' });
      return;
    }
    if (sample && state.items.length) return;
    const limits = getLimits();
    // The sample goes, and so does anything that could not be opened
    const stays = (i: Item) => !i.sample && (i.own !== null || !i.problem);
    const kept = state.items.filter(stays);
    state.items.filter((i) => !stays(i)).forEach(forget);
    const room = Math.max(0, limits.images - kept.length);
    const added = pictures.slice(0, room).map((file): Item => {
      const url = URL.createObjectURL(file);
      return { id: nextId++, file, url, preview: url, sample, own: null, crop: null, clear: false, result: null, problem: file.size > limits.imageBytes ? 'too-large' : null };
    });
    const first = !kept.length && !sample;
    outdate();
    set({
      items: [...kept, ...added],
      active: added[0]?.id ?? state.active,
      packing: null,
      phase: 'open',
      working: false,
      notice: pictures.length > room ? `Up to ${limits.images} images at a time. The rest were left out.` : null,
      // Settings tried out on the sample are kept, otherwise a picture starts as it is
      ...(first && !touched && { settings: { ...SAMPLE, format: ownFormat(added[0]!.file.type), shape: { kind: 'percent', value: 100 }, most: null } }),
    });
    for (const i of added) if (!i.problem) send({ type: 'open', id: i.id, file: i.file, maxPixels: limits.pixels });
    if (!added.length) make(0);
  },

  show(id: number) {
    set({ active: id, packing: null, notice: null });
    make(0);
  },

  /** Back to the sample, with the settings as they were at first. */
  clear() {
    outdate();
    state.items.forEach(forget);
    touched = false;
    set({ ...START, webp: state.webp });
  },

  remove(id: number) {
    const at = state.items.findIndex((i) => i.id === id);
    const item = state.items[at];
    if (!item) return;
    forget(item);
    const items = state.items.filter((i) => i.id !== id);
    set({ items, notice: null, packing: null, active: state.active === id ? (items[Math.min(at, items.length - 1)]?.id ?? 0) : state.active });
    make(0);
  },

  change(part: Partial<Settings>) {
    touched = true;
    set({ settings: { ...state.settings, ...part }, packing: null, phase: 'open', notice: null, items: state.items.map((i) => ({ ...i, result: null, problem: i.own ? null : i.problem })) });
    make();
  },

  /** Keeps a part of one picture. Pass a shape when the size has to be said in another way for the picture to keep its scale. */
  crop(id: number, crop: Area | null, shape?: Shape) {
    if (shape) bench.change({ shape });
    change(id, { crop, result: null, problem: null });
    set({ packing: null, phase: 'open', notice: null });
    make();
  },

  /** Cuts every picture to the same proportions, from the middle. Null brings the whole pictures back. */
  cropAll(ratio: number | null, shape?: Shape) {
    bench.change(shape ? { shape } : {});
    set({ items: state.items.map((i) => ({ ...i, crop: i.own && ratio ? centred(i.own, ratio) : null })) });
    make();
  },

  /** The visitor wants it made. What is on the mat has mostly been made already, and a set is made now. */
  async convert(): Promise<void> {
    const { settings } = state;
    set({ phase: 'converting', notice: null });
    if (state.items.length > 1) {
      if (await bench.makeAll()) set({ phase: 'converted' });
    } else {
      if (state.working) await new Promise((r) => waiting.set(ticket, r));
      if (state.settings === settings && state.phase === 'converting') set({ phase: find(state.active)?.result ? 'converted' : 'open' });
    }
    if (state.phase === 'converting') set({ phase: 'open' });
  },

  /** Every picture with the same settings, one after the other. Null when a setting changed meanwhile. */
  async makeAll(): Promise<Item[] | null> {
    const { settings } = state;
    set({ packing: 0 });
    for (const { id } of state.items) {
      const item = find(id);
      if (item?.own && !item.result && !item.problem) {
        outdate();
        const mine = ticket;
        await new Promise((r) => {
          waiting.set(mine, r);
          send({ type: 'make', id, ticket: mine, file: item.file, crop: item.crop, settings });
        });
      }
      if (state.settings !== settings || state.packing === null) return null;
      set({ packing: state.packing + 1 });
    }
    const failed = state.items.filter((i) => !i.result).length;
    set({ packing: null, notice: failed ? `${failed} of ${state.items.length} could not be made. Open ${failed === 1 ? 'its tab' : 'their tabs'} to see why.` : null });
    return state.items.filter((i) => i.result);
  },
};
