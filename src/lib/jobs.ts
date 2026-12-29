import type { ErrorCode, Outcome, Request, Response, Step } from '../workers/protocol.ts';
import { canSaveVideo, getLimits, isHandheld } from './limits.ts';
import { TimeLeft } from './time-left.ts';

export type Kind = 'image' | 'video';
/** ready: chosen and checked, nothing done yet. waiting: started, but others go first. */
export type Status = 'ready' | 'waiting' | 'working' | 'done' | 'failed';
export type Problem = ErrorCode | 'too-big-file' | 'too-long';

export interface Job {
  id: number;
  file: File;
  kind: Kind;
  status: Status;
  step: Step | null;
  /** Frames, for video. */
  done: number;
  total: number;
  startedAt: number;
  /** How long it took, once finished. */
  took: number;
  left: number | null;
  problem: Problem | null;
  outcome: Outcome | null;
}

export interface Snapshot {
  jobs: readonly Job[];
  /** Something to tell the visitor about files that were not taken. */
  notice: string | null;
}

const EMPTY: Snapshot = { jobs: [], notice: null };
const QUIET = 45; // seconds without a word before a worker counts as stuck

export const kindOf = (f: File): Kind | null =>
  /^image\/(png|jpeg|webp)$/.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name) ? 'image' : /^video\/(mp4|quicktime)$/.test(f.type) || /\.(mp4|mov)$/i.test(f.name) ? 'video' : null;

const createWorker = (kind: Kind) =>
  kind === 'image'
    ? new Worker(new URL('../workers/image.worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('../workers/video.worker.ts', import.meta.url), { type: 'module' });

function videoLength(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement('video');
    const finish = (value: number | null) => {
      clearTimeout(timer);
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 5000);
    el.preload = 'metadata';
    el.onloadedmetadata = () => finish(Number.isFinite(el.duration) ? el.duration : null);
    el.onerror = () => finish(null);
    el.src = url;
  });
}

/** Holds the visitor's files and runs them through the workers. Lives outside React; components subscribe to it. */
class JobQueue {
  #state: Snapshot = EMPTY;
  #listeners = new Set<() => void>();
  #nextId = 1;
  /** Goes up with every new set of files, so lanes of an older set know to stop. */
  #round = 0;
  #idle: Record<Kind, Worker[]> = { image: [], video: [] };
  #stop = new Map<number, () => void>();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };
  getSnapshot = () => this.#state;
  getServerSnapshot = () => EMPTY;

  #set(next: Partial<Snapshot>) {
    this.#state = { ...this.#state, ...next };
    for (const l of this.#listeners) l();
  }
  #patch(id: number, change: Partial<Job>) {
    this.#set({ jobs: this.#state.jobs.map((j) => (j.id === id ? { ...j, ...change } : j)) });
  }
  #get = (id: number) => this.#state.jobs.find((j) => j.id === id);

  /** Replaces the current files with new ones. Nothing is cleaned until start(). */
  add(files: File[]) {
    if (!files.length) return;
    const limits = getLimits();
    const known = files.map((file) => ({ file, kind: kindOf(file) }));
    const images = known.filter((f) => f.kind === 'image');
    const videos = known.filter((f) => f.kind === 'video');
    const notes: string[] = [];
    let taken: typeof known;
    if (videos.length) {
      taken = videos.slice(0, 1);
      if (videos.length > 1 || images.length) notes.push(`Videos go one at a time, so only ${videos[0]!.file.name} was added.`);
    } else {
      taken = images.slice(0, limits.images);
      if (images.length > limits.images) notes.push(`That’s more than ${limits.images} images, so the first ${limits.images} were added.`);
    }
    if (known.length > images.length + videos.length) notes.push('Fleck opens PNG, JPEG, WebP, MP4 and MOV files. Anything else was left out.');
    if (!taken.length) return this.#set({ notice: notes.join(' ') });

    this.clear();
    const jobs = taken.map(({ file, kind }): Job => ({
      id: this.#nextId++, file, kind: kind!, status: 'ready', step: null, done: 0, total: 0, startedAt: 0, took: 0, left: null, problem: null, outcome: null,
    }));
    this.#set({ jobs, notice: notes.join(' ') || null });
    // Say what can't be cleaned now, not after the visitor has pressed the button
    const round = this.#round;
    for (const job of jobs) {
      void this.#check(job).then((problem) => {
        if (problem && round === this.#round && this.#get(job.id)) this.#patch(job.id, { status: 'failed', problem });
      });
    }
  }

  /** Cleans every file that is ready. */
  start() {
    const ready = this.#state.jobs.filter((j) => j.status === 'ready');
    if (!ready.length) return;
    this.#set({ jobs: this.#state.jobs.map((j) => (j.status === 'ready' ? { ...j, status: 'waiting' } : j)), notice: null });
    const lanes = ready[0]!.kind === 'image' && !isHandheld() ? 2 : 1;
    for (let i = 0; i < lanes; i++) void this.#lane(this.#round);
  }

  /** Takes one file off the list. */
  remove(id: number) {
    this.#stop.get(id)?.();
    this.#set({ jobs: this.#state.jobs.filter((j) => j.id !== id) });
  }

  dismiss = () => this.#set({ notice: null });

  /** Stops running work and forgets every file. */
  clear() {
    this.#round++;
    for (const stop of [...this.#stop.values()]) stop();
    this.#set({ jobs: [], notice: null });
  }

  cancel(id: number) {
    this.#stop.get(id)?.();
    const status = this.#get(id)?.status;
    if (status === 'waiting' || status === 'working') this.#patch(id, { status: 'failed', problem: 'cancelled' });
  }

  async #lane(round: number) {
    while (round === this.#round) {
      const job = this.#state.jobs.find((j) => j.status === 'waiting');
      if (!job) return;
      this.#patch(job.id, { status: 'working', startedAt: performance.now() });
      const problem = await this.#check(job);
      if (round !== this.#round) return;
      if (this.#get(job.id)?.status !== 'working') continue; // cancelled while being checked
      if (problem) this.#patch(job.id, { status: 'failed', problem });
      else await this.#run(job);
    }
  }

  async #check({ file, kind }: Job): Promise<Problem | null> {
    const limits = getLimits();
    if (file.size > (kind === 'image' ? limits.imageBytes : limits.videoBytes)) return 'too-big-file';
    if (kind === 'image') return null;
    if (!canSaveVideo()) return 'no-video';
    const seconds = await videoLength(file);
    return seconds !== null && seconds > limits.videoSeconds + 0.5 ? 'too-long' : null;
  }

  #run({ id, file, kind }: Job): Promise<void> {
    const worker = this.#idle[kind].pop() ?? createWorker(kind);
    const started = performance.now();
    let clock: TimeLeft | null = null;
    return new Promise((resolve) => {
      let quiet = 0;
      const end = (change: Partial<Job>, keep: boolean) => {
        clearInterval(watch);
        worker.onmessage = null;
        worker.onerror = null;
        if (keep) this.#idle[kind].push(worker);
        else worker.terminate();
        this.#stop.delete(id);
        this.#patch(id, { left: null, took: performance.now() - started, ...change });
        resolve();
      };
      const watch = setInterval(() => {
        if (!document.hidden && ++quiet > QUIET) end({ status: 'failed', problem: 'stalled' }, false);
      }, 1000);
      this.#stop.set(id, () => end({ status: 'failed', problem: 'cancelled' }, false));

      worker.onerror = () => end({ status: 'failed', problem: 'failed' }, false);
      worker.onmessage = ({ data }: MessageEvent<Response>) => {
        if (data.id !== id) return;
        quiet = 0;
        if (data.type === 'step') {
          clock = null; // every step counts its own frames
          this.#patch(id, { step: data.step, done: 0, total: 0, left: null });
        }
        else if (data.type === 'progress') {
          const now = performance.now();
          clock ??= new TimeLeft(now);
          const left = clock.update(data.done, data.total, now);
          // Measuring is only the first part, so its own time left would mislead
          this.#patch(id, { done: data.done, total: data.total, left: this.#get(id)?.step === 'measure' ? null : left });
        } else if (data.type === 'done') end({ status: 'done', outcome: data.outcome }, true);
        else end({ status: 'failed', problem: data.code }, data.code !== 'failed');
      };
      worker.postMessage({ id, file, maxPixels: getLimits().pixels } satisfies Request);
    });
  }
}

export const queue = new JobQueue();
