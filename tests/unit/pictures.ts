// Pictures made in code, so the tests need no sample files and the clean original is always known.
import { IMAGE_MASK, decodeMask } from '../../src/engine/masks.ts';

export interface Picture { width: number; height: number; data: Uint8ClampedArray }

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export type Scene = 'dark' | 'bright' | 'gradient' | 'texture';

export function makeScene(scene: Scene, width: number, height: number, seed = 1): Picture {
  const data = new Uint8ClampedArray(width * height * 4);
  const next = random(seed);
  const waves = Array.from({ length: 6 }, () => ({ x: next() * 0.05, y: next() * 0.05, phase: next() * 6, size: 6 + next() * 14 }));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let v = scene === 'dark' ? 22 : scene === 'bright' ? 190 : 60 + (110 * (x + y)) / (width + height);
      if (scene === 'texture') for (const w of waves) v += Math.sin(x * w.x + y * w.y + w.phase) * w.size;
      const grain = scene === 'texture' ? (next() - 0.5) * 18 : 0;
      data[i] = v + grain;
      data[i + 1] = v * 0.9 + grain;
      data[i + 2] = v * 0.75 + 12 + grain;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

/** Blends the logo in the way Gemini does. size 48 is the 96px mask averaged down. */
export function addLogo(p: Picture, size: 96 | 48 = 96): Picture {
  const full = decodeMask(IMAGE_MASK.b64);
  const margin = (size * 2) / 3;
  const data = p.data.slice();
  const x0 = p.width - margin - size;
  const y0 = p.height - margin - size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = size === 96 ? full[y * 96 + x]! : (full[y * 2 * 96 + x * 2]! + full[y * 2 * 96 + x * 2 + 1]! + full[(y * 2 + 1) * 96 + x * 2]! + full[(y * 2 + 1) * 96 + x * 2 + 1]!) / 4;
      const i = ((y0 + y) * p.width + x0 + x) * 4;
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c]! * (1 - a) + 255 * a);
    }
  }
  return { ...p, data };
}
