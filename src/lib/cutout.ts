// State of the background remover. One file at a time; components subscribe to it.
import type { Rgb } from '../engine/cutout/key';
import type { CutoutRequest, CutoutResponse, CutoutStep, How, Outline } from '../workers/cutout.worker';
import { getLimits, isHandheld } from './limits';

export type Behind = { kind: 'clear' } | { kind: 'colour'; colour: string } | { kind: 'picture'; picture: ImageBitmap; name: string };
export type CutoutProblem = Extract<CutoutResponse, { type: 'failed' }>['why'] | 'no-screen' | 'too-long' | 'too-big-file';
export interface Cut { colours: ImageBitmap; mask: ImageBitmap; outline: Outline }
export interface CutoutState {
  id: number;
  file: File | null;
  url: string | null;
  video: boolean;
  width: number;
  height: number;
  how: How;
  /** The colour of the screen, found or picked */
  key: Rgb | null;
  strength: number;
  behind: Behind;
  /** Opened, and nothing happens until begin() */
  waiting: boolean;
  step: CutoutStep | null;
  done: number;
  cut: Cut | null;
  film: Blob | null;
  problem: CutoutProblem | null;
  notice: string | null;
}

const START: CutoutState = { id: 0, file: null, url: null, video: false, width: 0, height: 0, how: 'subject', key: null, strength: 0.4, behind: { kind: 'clear' }, waiting: false, step: null, done: 0, cut: null, film: null, problem: null, notice: null };
const GREEN: Rgb = [40, 170, 75];

let state = START;
let worker: Worker | null = null;
let ticket = 0;
let nextId = 1;
let timer = 0;
/** The visitor has already said what to do, so a picture isn't asked about again */
let atOnce = false;
const listeners = new Set<() => void>();

function set(part: Partial<CutoutState>) {
  state = { ...state, ...part };
  listeners.forEach((l) => l());
}
const forget = (cut: Cut | null) => {
  cut?.colours.close();
  cut?.mask.close();
};
const send = (m: CutoutRequest, give: Transferable[] = []) => getWorker().postMessage(m, give);

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../workers/cutout.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data: m }: MessageEvent<CutoutResponse>) => {
    if (m.type === 'opened') {
      if (m.id !== state.id) return;
      // A screen that is plainly there needs no model, and gives the better edge
      set({ width: m.width, height: m.height, key: m.screen, how: m.screen || state.video ? 'screen' : 'subject' });
      if (state.video && !m.screen) return set({ problem: 'no-screen', step: null, key: GREEN });
      return atOnce ? run() : set({ step: null, waiting: true });
    }
    if (m.type === 'failed' && m.ticket === undefined) {
      if (m.id === state.id) set({ problem: m.why, step: null });
      return;
    }
    if (m.ticket !== ticket) {
      if (m.type === 'cut') forget(m);
      return;
    }
    if (m.type === 'step') set({ step: m.step, done: m.done });
    else if (m.type === 'cut') {
      const old = state.cut;
      set({ cut: { colours: m.colours, mask: m.mask, outline: m.outline }, step: null, problem: null });
      forget(old);
    } else if (m.type === 'filmed') set({ film: m.blob, step: null });
    else set({ problem: m.why, step: null });
  };
  worker.onerror = () => {
    worker?.terminate();
    worker = null;
    set({ problem: 'failed', step: null });
  };
  return worker;
}

/** Cuts again, after a short pause so that a slider doesn't start a run for every step. */
function run(pause = 0) {
  clearTimeout(timer);
  ticket++;
  const { id, how, key, strength } = state;
  set({ waiting: false, step: state.cut ? state.step : 'looking', done: 0, film: null, problem: null });
  timer = window.setTimeout(() => send({ type: 'cut', id, ticket, how, key: key ?? GREEN, strength }), pause);
}

export const cutout = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  getSnapshot: () => state,
  getServerSnapshot: () => START,

  /** Opens the first file that fits. With `start` the work begins as soon as it is open. */
  add(files: readonly File[], start = false) {
    const known = files.filter((f) => /^(image|video)\//.test(f.type) || /\.(png|jpe?g|webp|gif|avif|hei[cf]|mp4|mov|webm)$/i.test(f.name));
    const file = known[0];
    if (!file) return files.length ? set({ notice: 'This works with pictures, and with green screen videos.' }) : undefined;
    const video = file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name);
    cutout.clear();
    atOnce = start;
    const limits = getLimits();
    const id = nextId++;
    set({ id, file, url: URL.createObjectURL(file), video, step: 'looking', notice: files.length > 1 ? `One at a time here, so only ${file.name} was opened.` : null });
    if (file.size > (video ? limits.videoBytes : limits.imageBytes)) return set({ problem: 'too-big-file', step: null });
    send({ type: 'open', id, file, video, maxPixels: limits.pixels, work: isHandheld() ? 760 : 1100 });
  },

  begin: () => run(),

  /** The page is open, so a picture is likely to follow. */
  warm: () => send({ type: 'warm' }),

  setHow(how: How) {
    if (how === state.how) return;
    set({ how, key: state.key ?? GREEN });
    run();
  },
  setKey(key: Rgb) {
    set({ key, how: 'screen' });
    run();
  },
  setStrength(strength: number) {
    set({ strength });
    run(120);
  },
  setBehind(behind: Behind) {
    set({ behind, film: null });
  },

  /** Makes the whole video. */
  film() {
    const { file, id, key, strength, behind } = state;
    if (!file || !key) return;
    ticket++;
    const at = ticket;
    set({ step: 'filming', done: 0, film: null, problem: null });
    void (async () => {
      const fill = behind.kind === 'picture' ? { kind: 'picture' as const, picture: await createImageBitmap(behind.picture) } : behind;
      if (at === ticket) send({ type: 'film', id, ticket: at, file, key, strength, fill }, fill.kind === 'picture' ? [fill.picture] : []);
    })();
  },
  stop() {
    ticket++;
    send({ type: 'stop' });
    set({ step: null });
  },
  clear() {
    clearTimeout(timer);
    ticket++;
    if (worker) send({ type: 'stop' });
    if (state.url) URL.revokeObjectURL(state.url);
    forget(state.cut);
    set({ ...START, behind: state.behind });
  },
};
