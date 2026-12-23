import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VIDEO_MASK, decodeMask } from '../../src/engine/masks.ts';
import { createRemover, detectLogo, type YuvFrame } from '../../src/engine/video/index.ts';

const W = 640;
const H = 720;
const mask = decodeMask(VIDEO_MASK.b64);

/** A moving pattern, with or without the logo, in limited-range I420. */
function makeFrame(n: number, logo: boolean): YuvFrame {
  const cw = W / 2;
  const ch = H / 2;
  const f: YuvFrame = { width: W, height: H, y: new Uint8Array(W * H), u: new Uint8Array(cw * ch).fill(118), v: new Uint8Array(cw * ch).fill(136), strideY: W, strideU: cw, strideV: cw };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f.y[y * W + x] = 90 + 40 * Math.sin((x + n * 6) / 31) + 25 * Math.cos((y - n * 3) / 23);
  if (!logo) return f;
  const { size, marginRight, marginBottom } = VIDEO_MASK;
  const x0 = W - marginRight - size;
  const y0 = H - marginBottom - size;
  const blend = (v: number, a: number, white: number) => Math.round(v * (1 - a) + white * a);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y0 + y) * W + x0 + x;
    f.y[i] = blend(f.y[i]!, mask[y * size + x]!, 235);
  }
  for (let y = 0; y < size; y += 2) for (let x = 0; x < size; x += 2) {
    const a = (mask[y * size + x]! + mask[y * size + x + 1]! + mask[(y + 1) * size + x]! + mask[(y + 1) * size + x + 1]!) / 4;
    const i = ((y0 + y) / 2) * cw + (x0 + x) / 2;
    f.u[i] = blend(f.u[i]!, a, 128);
    f.v[i] = blend(f.v[i]!, a, 128);
  }
  return f;
}
const clip = (logo: boolean) => Array.from({ length: 24 }, (_, i) => makeFrame(i * 5, logo));

test('finds the logo and restores every frame', () => {
  const samples = clip(true);
  const found = detectLogo(samples);
  assert.ok(found.found);
  assert.deepEqual([Math.round(found.placement.x), Math.round(found.placement.y), Math.round(found.placement.size)], [W - 144, H - 144, 48]);
  assert.ok(Math.abs(found.opacity - 0.3036) < 0.01);

  const remover = createRemover(found, W, H, { samples });
  for (let n = 0; n < 12; n++) {
    const f = makeFrame(n, true);
    const clean = makeFrame(n, false);
    remover.process(f);
    // The engine's white is measured from real encoded videos and sits just under the ideal 235 drawn here
    let worst = 0;
    let total = 0;
    for (let i = 0; i < f.y.length; i++) {
      const d = Math.abs(f.y[i]! - clean.y[i]!);
      worst = Math.max(worst, d);
      total += d;
    }
    const mean = total / 48 ** 2;
    assert.ok(worst <= 5 && mean < 1, `frame ${n}: brightness error up to ${worst}, ${mean.toFixed(2)} on average`);
  }
});

test('finds nothing in a clip without a logo', () => {
  assert.equal(detectLogo(clip(false)).found, false);
});
