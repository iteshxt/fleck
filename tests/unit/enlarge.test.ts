import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enlarge, stripTops, type Raster } from '../../src/engine/enlarge/enlarge.ts';

function make(width: number, height: number, paint: (x: number, y: number) => [number, number, number, number]): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 4);
  return { data, width, height };
}
const whole = (r: Raster) => ({ x: 0, y: 0, width: r.width, height: r.height });
function run(src: Raster, width: number, height: number, area = whole(src), tops?: number[]) {
  const out = new Uint8ClampedArray(width * height * 4);
  for (const s of enlarge(src, area, width, height, tops)) out.set(s.data, s.y * width * 4);
  return out;
}
/** Smooth waves with a hard edge, sampled the way a camera does: each pixel is the mean of what it covers. */
const scene = (size: number, full = 384) => {
  const k = full / size;
  return make(size, size, (x, y) => {
    let sum = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
      const u = x * k + i;
      const v = y * k + j;
      sum += u + v * 0.4 > 260 ? 210 : 90 + 50 * Math.sin(u / 5) * Math.cos(v / 7);
    }
    const g = Math.round(sum / k / k);
    return [g, 255 - g, g, 255];
  });
};
const error = (a: Uint8ClampedArray, b: Uint8ClampedArray) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]!) ** 2, 0) / a.length);

test('comes closer to the real picture than a plain stretch', () => {
  const small = scene(192);
  const truth = scene(384).data;
  const stretched = make(384, 384, (x, y) => {
    const at = (v: number) => Math.max(0, Math.min(191, v));
    const u = (x + 0.5) / 2 - 0.5;
    const v = (y + 0.5) / 2 - 0.5;
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const p = (a: number, b: number, c: number) => small.data[(at(b) * 192 + at(a)) * 4 + c]!;
    const mix = (c: number) => (p(i, j, c) * (1 - u + i) + p(i + 1, j, c) * (u - i)) * (1 - v + j) + (p(i, j + 1, c) * (1 - u + i) + p(i + 1, j + 1, c) * (u - i)) * (v - j);
    return [mix(0), mix(1), mix(2), 255];
  });
  const [ours, plain] = [error(run(small, 384, 384), truth), error(stretched.data, truth)];
  assert.ok(ours < plain * 0.9, `${ours.toFixed(2)} against ${plain.toFixed(2)}`);
});

test('keeps flat colour flat, and adds no pale rim to an edge', () => {
  assert.ok(run(make(40, 30, () => [12, 130, 250, 255]), 130, 90).every((v, i) => v === [12, 130, 250, 255][i % 4]));
  const out = run(make(40, 40, (x) => (x < 20 ? [60, 60, 60, 255] : [180, 180, 180, 255])), 120, 120);
  for (let i = 0; i < out.length; i += 4) assert.ok(out[i]! >= 50 && out[i]! <= 190, `${out[i]}`);
});

test('gives the same picture however the strips are shared', () => {
  const src = scene(192);
  const all = run(src, 500, 500);
  const tops = stripTops(500);
  assert.ok(tops.length > 2);
  const halves = [tops.filter((_, i) => i % 2 === 0), tops.filter((_, i) => i % 2 === 1)].map((t) => run(src, 500, 500, whole(src), t));
  assert.deepEqual(halves[0]!.map((v, i) => v || halves[1]![i]!), all);
});

test('no seam between two strips', () => {
  const out = run(make(150, 150, (x, y) => [x + y / 2, 100, 100, 255]), 450, 450);
  const jump = (y: number) => Math.abs(out[(y * 450 + 200) * 4]! - out[((y - 1) * 450 + 200) * 4]!);
  assert.ok(jump(192) <= 1 && jump(384) <= 1);
});

test('keeps clear parts clear and their edge clean', () => {
  const out = run(make(40, 40, (x) => (x < 20 ? [0, 255, 0, 0] : [200, 0, 0, 255])), 100, 100);
  assert.equal(out[(50 * 100 + 10) * 4 + 3], 0);
  for (let x = 0; x < 100; x++) {
    const i = (50 * 100 + x) * 4;
    if (out[i + 3]! > 8) assert.ok(out[i + 1]! < 3, 'the hidden green must not show');
  }
});

test('enlarges a cropped part', () => {
  const src = make(60, 40, (x) => (x < 30 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
  const out = run(src, 80, 80, { x: 32, y: 5, width: 25, height: 25 });
  assert.ok(out[(40 * 80 + 4) * 4 + 2]! > 230 && out[(40 * 80 + 4) * 4]! < 25);
});
