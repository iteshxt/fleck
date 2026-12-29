/**
 * The network that draws the missing detail: Real-ESRGAN's small general model, half mixed with its version that smooths
 * less. 34 convolutions of 3 by 3 over 64 channels, then every pixel becomes 4 by 4.
 */
export const SCALE = 4;
export const CHANNELS = 64;
const MIDDLE = 32;

export interface Layer {
  inputs: number;
  outputs: number;
  /** outputs × inputs × 3 × 3 */
  weights: Float32Array;
  bias: Float32Array;
  /** What is left of numbers below zero, for each channel. The last layer has none */
  slopes: Float32Array | null;
}

const layer = (inputs: number, outputs: number, slopes: boolean) => ({ inputs, outputs, slopes });
const SHAPE = [layer(3, CHANNELS, true), ...Array.from({ length: MIDDLE }, () => layer(CHANNELS, CHANNELS, true)), layer(CHANNELS, 3 * SCALE * SCALE, false)];
export const NUMBERS = SHAPE.reduce((n, l) => n + l.inputs * l.outputs * 9 + l.outputs * (l.slopes ? 2 : 1), 0);

/** 16-bit numbers to normal ones. */
function widen(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(bytes.byteLength / 2);
  for (let i = 0; i < out.length; i++) {
    const h = view.getUint16(i * 2, true);
    const power = (h >> 10) & 31;
    const rest = h & 1023;
    out[i] = (h & 0x8000 ? -1 : 1) * (power ? 2 ** (power - 15) * (1 + rest / 1024) : (rest / 1024) * 2 ** -14);
  }
  return out;
}

export function readNetwork(bytes: Uint8Array): Layer[] {
  if (bytes.length !== NUMBERS * 2) throw new Error('Not the network');
  const all = widen(bytes);
  let at = 0;
  const take = (n: number) => all.subarray(at, (at += n));
  return SHAPE.map((l) => ({ inputs: l.inputs, outputs: l.outputs, weights: take(l.inputs * l.outputs * 9), bias: take(l.outputs), slopes: l.slopes ? take(l.outputs) : null }));
}
