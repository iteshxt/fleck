import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VIDEO_MASK, decodeMask } from '../../src/engine/masks.ts';
import { createFrameRemover, createRemover, detectLogo, findLogo, StrengthMeter, type YuvFrame } from '../../src/engine/video/index.ts';

const W = 640;
const H = 720;
const mask = decodeMask(VIDEO_MASK.b64);

/** A moving pattern in limited-range I420, with the logo stamped on it 0 or more times (or in between, as in a dissolve). */
function makeFrame(n: number, stamps: number, bar = false): YuvFrame {
  const cw = W / 2;
  const ch = H / 2;
  const f: YuvFrame = { width: W, height: H, y: new Uint8Array(W * H), u: new Uint8Array(cw * ch).fill(118), v: new Uint8Array(cw * ch).fill(136), strideY: W, strideU: cw, strideV: cw };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f.y[y * W + x] = 90 + 40 * Math.sin((x + n * 6) / 31) + 25 * Math.cos((y - n * 3) / 23);
  // Something dark that passes behind the logo
  if (bar) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(x - (W - 120) - (y - (H - 120)) * 0.3) < 13) f.y[y * W + x] = f.y[y * W + x]! * 0.45;
  if (!stamps) return f;
  const opacity = (a: number) => 1 - (1 - a) ** stamps;
  const { size, marginRight, marginBottom } = VIDEO_MASK;
  const x0 = W - marginRight - size;
  const y0 = H - marginBottom - size;
  const blend = (v: number, a: number, white: number) => Math.round(v * (1 - a) + white * a);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y0 + y) * W + x0 + x;
    f.y[i] = blend(f.y[i]!, opacity(mask[y * size + x]!), 235);
  }
  for (let y = 0; y < size; y += 2) for (let x = 0; x < size; x += 2) {
    const a = (mask[y * size + x]! + mask[y * size + x + 1]! + mask[(y + 1) * size + x]! + mask[(y + 1) * size + x + 1]!) / 4;
    const i = ((y0 + y) / 2) * cw + (x0 + x) / 2;
    f.u[i] = blend(f.u[i]!, opacity(a), 128);
    f.v[i] = blend(f.v[i]!, opacity(a), 128);
  }
  return f;
}
const clip = (logo: number) => Array.from({ length: 24 }, (_, i) => makeFrame(i * 5, logo));

test('finds the logo and restores every frame', () => {
  const samples = clip(1);
  const found = detectLogo(samples);
  assert.ok(found.found);
  assert.deepEqual([Math.round(found.placement.x), Math.round(found.placement.y), Math.round(found.placement.size)], [W - 144, H - 144, 48]);
  assert.ok(Math.abs(found.opacity - 0.3036) < 0.01);

  const remover = createRemover(found, W, H, { samples });
  for (let n = 0; n < 12; n++) {
    const f = makeFrame(n, 1);
    const clean = makeFrame(n, 0);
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
  assert.equal(detectLogo(clip(0)).found, false);
});

/** Runs a clip with one strength per frame through the whole engine. */
function run(stamps: number[]) {
  const frames = stamps.map((n, t) => makeFrame(t, n));
  const samples = Array.from({ length: 24 }, (_, i) => makeFrame(Math.floor(((i + 0.5) / 24) * stamps.length), stamps[Math.floor(((i + 0.5) / 24) * stamps.length)]!));
  const found = findLogo(samples);
  assert.ok(found.found, 'the logo has to be found');
  const meter = new StrengthMeter(found, W, H);
  for (const f of frames) meter.add(f);
  const measured = meter.solve();
  const remover = createFrameRemover(found, W, H, meter, measured, samples);
  const errors = frames.map((f, t) => {
    remover.process(f);
    const clean = makeFrame(t, 0);
    const { x, y, w, h } = remover.area;
    let sum = 0;
    let outside = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const d = Math.abs(f.y[j * W + i]! - clean.y[j * W + i]!);
      if (i >= x && i < x + w && j >= y && j < y + h) sum += d;
      else outside += d;
    }
    assert.equal(outside, 0, 'nothing outside the logo area may change');
    return sum / 48 ** 2;
  });
  return { measured, errors, leftover: remover.leftover() };
}
const times = (n: number, count: number) => Array<number>(count).fill(n);

test('measures a solid, a faint and a missing logo in the same clip', () => {
  const stamps = [...times(6, 30), ...times(2, 26), ...times(0, 24), ...times(1, 28)];
  const { measured, errors, leftover } = run(stamps);
  assert.deepEqual(measured, stamps);
  assert.ok(Math.max(...errors) < 9, `largest mean error ${Math.max(...errors).toFixed(1)}`);
  assert.ok(leftover < 0.05, `a trace in ${(leftover * 100).toFixed(1)}% of the frames`);
});

test('follows the strength while two clips dissolve into each other', () => {
  const opacity = (n: number) => 1 - (1 - 0.3036) ** n;
  const between = Array.from({ length: 12 }, (_, i) => {
    const a = opacity(3) + ((opacity(1) - opacity(3)) * (i + 1)) / 13;
    return Math.log(1 - a) / Math.log(1 - 0.3036);
  });
  const stamps = [...times(3, 30), ...between, ...times(1, 30)];
  const { measured } = run(stamps);
  stamps.forEach((n, t) => assert.ok(Math.abs(measured[t]! - n) < 0.3, `frame ${t}: ${measured[t]} instead of ${n.toFixed(2)}`));
});

test('a brief disturbance does not change the strength', () => {
  const found = findLogo(Array.from({ length: 24 }, (_, i) => makeFrame(i * 2, 1)));
  assert.ok(found.found);
  const meter = new StrengthMeter(found, W, H);
  for (let t = 0; t < 60; t++) meter.add(makeFrame(t, 1, t >= 20 && t < 26));
  assert.ok(meter.solve().every((n) => n === 1));
});

test('says so when a trace is left', () => {
  const frames = Array.from({ length: 30 }, (_, t) => makeFrame(t, 3));
  const found = findLogo(clip(1));
  assert.ok(found.found);
  const meter = new StrengthMeter(found, W, H);
  for (const f of frames) meter.add(f);
  const wrong = createFrameRemover(found, W, H, meter, times(1, 30), clip(1)); // far too little is taken off
  for (const f of frames) wrong.process(f);
  assert.ok(wrong.leftover() > 0.9);
});
