/** Messages between the page and the workers. Every message carries the job id. */
export type ErrorCode =
  | 'unreadable'      // the file could not be decoded
  | 'incomplete'      // a cut-off download
  | 'too-large'       // more pixels than this browser can hold
  | 'no-video'        // this browser cannot read or save video at this size
  | 'cancelled'
  | 'stalled'
  | 'failed';

export type Step = 'read' | 'find' | 'measure' | 'remove' | 'copy' | 'save';

export interface Request {
  id: number;
  file: File;
  /** Largest picture this device should be asked to hold. */
  maxPixels: number;
}
export interface Outcome {
  blob: Blob;
  /** False when no logo was found and only the metadata was cleared. */
  found: boolean;
  box: { x: number; y: number; width: number; height: number } | null;
  width: number;
  height: number;
  /** Share of the frames, 0..1, where the shape of the logo can still be made out. Video only. */
  trace?: number;
}
export type Response =
  | { id: number; type: 'step'; step: Step }
  | { id: number; type: 'progress'; done: number; total: number }
  | { id: number; type: 'done'; outcome: Outcome }
  | { id: number; type: 'error'; code: ErrorCode; detail: string };

export class JobError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, detail = code as string) {
    super(detail);
    this.code = code;
  }
}

export interface Report {
  step(s: Step): void;
  progress(done: number, total: number): void;
}

/** Runs a job for every incoming message and reports how it went. */
export function serve(job: (request: Request, report: Report) => Promise<Outcome>): void {
  const scope = self as unknown as DedicatedWorkerGlobalScope;
  const post = (m: Response) => scope.postMessage(m);
  scope.onmessage = async ({ data }: MessageEvent<Request>) => {
    const { id } = data;
    let last = 0;
    try {
      const outcome = await job(data, {
        step: (step) => post({ id, type: 'step', step }),
        progress(done, total) {
          const now = performance.now();
          if (now - last < 60 && done < total) return;
          last = now;
          post({ id, type: 'progress', done, total });
        },
      });
      post({ id, type: 'done', outcome });
    } catch (e) {
      const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      post({ id, type: 'error', code: e instanceof JobError ? e.code : 'failed', detail });
    }
  };
}
