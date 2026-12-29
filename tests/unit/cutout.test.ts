import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyMask } from '../../src/engine/cutout/apply.ts';
import { findScreen, removeScreen, type Rgb } from '../../src/engine/cutout/key.ts';
import { findSubject, join, settle, SIDE } from '../../src/engine/cutout/mask.ts';

const W = 160;
const H = 120;
function paint(at: (x: number, y: number) => readonly number[]) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([...at(x, y), 255], (y * W + x) * 4);
  return data;
}
/** How much of the subject is at a place: a disc with a soft edge. */
const disc = (x: number, y: number) => Math.max(0, Math.min(1, (34 - Math.hypot(x - 80, y - 60)) / 4 + 0.5));
const RED = [200, 60, 50] as const;
/** The disc in front of a screen with uneven light. */
const shot = (key: Rgb) => paint((x, y) => {
  const a = disc(x, y);
  const light = 0.75 + (x / W) * 0.4;
  return RED.map((c, i) => c * a + key[i]! * light * (1 - a));
});

for (const [name, key] of [['green', [40, 170, 75]], ['blue', [30, 70, 190]]] as [string, Rgb][]) {
  test(`takes a ${name} screen away and leaves the subject whole`, () => {
    const picture = shot(key);
    const found = findScreen(picture, W, H);
    assert.ok(found, 'the screen has to be found');
    removeScreen(picture, found, 0.4);
    let wrong = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const truth = disc(x, y);
      const alpha = picture[i + 3]! / 255;
      if (truth === 0) assert.equal(alpha, 0, `screen left at ${x},${y}`);
      if (truth === 1) {
        assert.equal(alpha, 1, `hole at ${x},${y}`);
        assert.ok(Math.abs(picture[i]! - 200) < 3 && Math.abs(picture[i + 1]! - 60) < 12, 'the colours stay');
      }
      wrong += Math.abs(alpha - truth);
    }
    assert.ok(wrong / (W * H) < 0.02);
  });
}

test('does not take a lawn, a sky or a grey wall for a screen', () => {
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  assert.equal(findScreen(paint(() => [60 + rnd() * 110, 90 + rnd() * 130, 30 + rnd() * 60]), W, H), null);
  assert.equal(findScreen(paint((_, y) => [90 + y, 140 + y * 0.7, 215]), W, H), null);
  assert.equal(findScreen(paint(() => [128, 130, 127]), W, H), null);
});

test('leaves colours that are not the screen alone', () => {
  const picture = paint((x) => (x < 80 ? [230, 210, 60] : [120, 90, 150]));
  removeScreen(picture, [40, 170, 75], 0.4);
  assert.ok(picture.every((v, i) => i % 4 !== 3 || v === 255));
});

test('finds the subject, and says when there is none', () => {
  const mask = new Float32Array(SIDE * SIDE);
  assert.equal(findSubject(mask), null);
  for (let y = 100; y < 200; y++) for (let x = 60; x < 120; x++) mask[y * SIDE + x] = 1;
  const box = findSubject(mask)!;
  assert.ok(box.x * SIDE < 60 && (box.x + box.width) * SIDE > 120 && box.width < 0.35);
});

test('drops doubtful islands and keeps the subject', () => {
  const data = new Float32Array(SIDE * SIDE);
  const fill = (x0: number, y0: number, size: number, v: number) => {
    for (let y = y0; y < y0 + size; y++) for (let x = x0; x < x0 + size; x++) data[y * SIDE + x] = v;
  };
  fill(100, 100, 90, 0.95);
  fill(20, 20, 40, 0.45);
  fill(280, 280, 6, 0.99);
  const out = settle({ data, width: SIDE, height: SIDE }).data;
  assert.ok(out[140 * SIDE + 140]! > 0.99);
  assert.equal(out[40 * SIDE + 40], 0);
  assert.equal(out[283 * SIDE + 283], 0);
});

test('a surer second look decides', () => {
  const first = { data: new Float32Array(SIDE * SIDE).fill(0.45), width: SIDE, height: SIDE };
  const close = { data: new Float32Array(SIDE * SIDE).fill(0.98), width: SIDE, height: SIDE };
  const out = join(first, close, { x: 0.25, y: 0.25, width: 0.5, height: 0.5 }).data;
  assert.ok(out[160 * SIDE + 160]! > 0.9);
  assert.ok(out[10 * SIDE + 10]! < 0.3, 'outside the close look, doubt counts as nothing');
});

test('moves a rough mask to the real edge', () => {
  const truth = (x: number, y: number) => +(Math.hypot(x - 80, y - 60) < 34);
  const data = paint((x, y) => (truth(x, y) ? [210, 180, 60] : [30, 60, 90]));
  // A mask from a coarse grid, 10 pixels a cell
  const mask = { data: new Float32Array(16 * 12), width: 16, height: 12 };
  for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) mask.data[y * 16 + x] = truth(x * 10 + 5, y * 10 + 5);
  applyMask({ data, width: W, height: H }, mask, 160);
  let wrong = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) wrong += Math.abs(data[(y * W + x) * 4 + 3]! / 255 - truth(x, y));
  assert.ok(wrong / (W * H) < 0.03, `${((wrong / (W * H)) * 100).toFixed(1)}% off`);
});
