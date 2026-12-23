import type { Job, Problem } from './jobs.ts';

const PROBLEMS: Record<Problem, (j: Job, handheld: boolean) => string> = {
  unreadable: (j) => (j.kind === 'image' ? 'This file could not be opened. Try the original PNG or JPEG.' : 'This video could not be opened. Try the original MP4 from Gemini.'),
  incomplete: () => 'This video is cut off, so the download may not have finished. Download it again and retry.',
  'too-large': () => 'This picture has more pixels than this device can handle. Try a computer.',
  'too-big-file': (j) => (j.kind === 'image' ? 'This file is over 50 MB. Try a smaller copy.' : 'This video file is too big for this device.'),
  'too-long': (_, handheld) => (handheld ? 'On phones, videos can be up to 30 seconds. Open Fleck on a computer for longer ones.' : 'Videos can be up to 3 minutes. Trim it and try again.'),
  'no-video': (_, handheld) => (handheld ? 'This phone’s browser can’t save this video. Open Fleck on a computer to clean videos. Images work here.' : 'This browser can’t save this video. Try a current version of Chrome or Edge. Images work here.'),
  cancelled: () => 'Cancelled.',
  stalled: () => 'Your browser stopped responding. Try again, or try Chrome or Edge.',
  failed: () => 'Something went wrong with this file. Try again, or try another browser.',
};
export const sayProblem = (j: Job, handheld: boolean) => PROBLEMS[j.problem ?? 'failed'](j, handheld);

const saySize = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

export function sayStep(j: Job): string {
  if (j.status === 'ready') return `${saySize(j.file.size)}, ready to clean`;
  if (j.status === 'waiting') return 'Waiting its turn';
  if (j.kind === 'image') return j.step === 'save' ? 'Saving a clean copy' : j.step === 'remove' ? 'Finding and removing the logo' : 'Reading the picture';
  switch (j.step) {
    case 'find': return 'Looking for the logo';
    case 'measure': return j.total ? `Measuring the logo in frame ${j.done} of ${j.total}` : 'Measuring the logo';
    case 'remove': return j.total ? `Cleaning frame ${j.done} of ${j.total}` : 'Getting ready to clean';
    case 'copy': return 'No logo found. Clearing the file data';
    case 'save': return 'Saving your video';
    default: return 'Reading the video';
  }
}

/** Share of frames with a visible trace that is worth mentioning. Clean videos measure below 0.01. */
const TRACE = 0.05;

export function sayResult(j: Job): string {
  // Never claim more than the check of the finished frames allows
  if (j.outcome?.found && (j.outcome.trace ?? 0) > TRACE) return 'Logo removed, but a faint trace may show in places. File data cleared';
  if (j.outcome?.found) return 'Logo removed, file data cleared';
  return `No logo found. File data cleared, ${j.kind === 'image' ? 'picture' : 'video'} unchanged`;
}

/** How far along a job is, 0..1, from the step it is really on. */
export function howFar(j: Job): number {
  if (j.status === 'done') return 1;
  if (j.kind === 'image') return j.step === 'save' ? 0.85 : j.step === 'remove' ? 0.5 : j.step === 'read' ? 0.12 : 0;
  if (j.step === 'save') return 0.98;
  if (j.step === 'measure') return 0.06 + (0.16 * j.done) / (j.total || 1);
  if (j.total) return 0.22 + (0.74 * j.done) / j.total;
  if (j.step === 'remove') return 0.22;
  return j.step === 'find' ? 0.06 : j.step === 'read' ? 0.02 : 0;
}
