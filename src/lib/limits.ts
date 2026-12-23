const MB = 1024 * 1024;

export interface Limits {
  images: number;
  imageBytes: number;
  pixels: number;
  videoBytes: number;
  videoSeconds: number;
}

const COMPUTER: Limits = { images: 20, imageBytes: 50 * MB, pixels: 40e6, videoBytes: 500 * MB, videoSeconds: 180 };
// Careful starting values: phones give a page far less memory
const PHONE: Limits = { images: 20, imageBytes: 50 * MB, pixels: 24e6, videoBytes: 100 * MB, videoSeconds: 30 };

/** Touch only, no mouse. Says how careful to be with memory, not what the browser can do. */
export const isHandheld = () => matchMedia('(pointer: coarse) and (hover: none)').matches;
export const getLimits = (): Limits => (isHandheld() ? PHONE : COMPUTER);
export const canSaveVideo = () => typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof VideoFrame !== 'undefined';
