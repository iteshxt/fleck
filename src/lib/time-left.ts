/** Estimates the time left from recent speed. Says nothing until it has seen enough to be honest. */
export class TimeLeft {
  #start: number;
  #last: { at: number; done: number };
  #perItem = 0;
  #shown: number | null = null;

  constructor(now: number) {
    this.#start = now;
    this.#last = { at: now, done: 0 };
  }

  /** Milliseconds left, or null while it is too early to tell. */
  update(done: number, total: number, now: number): number | null {
    const items = done - this.#last.done;
    if (items > 0) {
      const speed = (now - this.#last.at) / items;
      this.#perItem = this.#perItem ? this.#perItem * 0.85 + speed * 0.15 : speed;
      this.#last = { at: now, done };
    }
    if (done < 10 || now - this.#start < 500) return null;
    const left = this.#perItem * (total - done);
    // Small upward wobbles are noise; only a real slowdown may push the number up
    if (this.#shown === null || left < this.#shown || left > this.#shown * 1.25) this.#shown = left;
    return this.#shown;
  }
}

export function sayDuration(ms: number): string {
  if (ms < 9950) return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

export function sayTimeLeft(ms: number): string {
  const s = Math.max(1, Math.ceil(ms / 1000));
  if (s < 60) return `About ${s} s left`;
  return `About ${Math.round(s / 60)} min left`;
}
