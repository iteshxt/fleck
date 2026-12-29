import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as ort from 'onnxruntime-web/wasm';
import { readNetwork } from '../../src/engine/upscale/network.ts';
import { toOnnx } from '../../src/engine/upscale/onnx.ts';
import { busiest, cutUp, fillClear, finish, holdColours, takeOut } from '../../src/engine/upscale/pieces.ts';

const flat = (w: number, h: number, c: number[]) => Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => c[i % 4]!);

test('pieces cover every pixel once, with enough around them', () => {
  for (const [w, h, side] of [[100, 80, 320], [321, 320, 320], [336, 189, 256], [1344, 756, 320], [273, 1999, 320], [320, 900, 256]] as const) {
    const seen = new Uint8Array(w * h);
    for (const p of cutUp(w, h, side)) {
      assert.ok(p.width <= side && p.height <= side && p.x >= 0 && p.y >= 0 && p.x + p.width <= w && p.y + p.height <= h);
      const k = p.keep;
      // 24 pixels to every side that isn't the picture's own edge
      if (k.x > 0) assert.ok(k.x - p.x >= 24, `left ${w}×${h}`);
      if (k.y > 0) assert.ok(k.y - p.y >= 24, `top ${w}×${h}`);
      if (k.x + k.width < w) assert.ok(p.x + p.width - k.x - k.width >= 24, `right ${w}×${h}`);
      if (k.y + k.height < h) assert.ok(p.y + p.height - k.y - k.height >= 24, `bottom ${w}×${h}`);
      for (let y = k.y; y < k.y + k.height; y++) for (let x = k.x; x < k.x + k.width; x++) seen[y * w + x]!++;
    }
    assert.ok(seen.every((n) => n === 1), `${w}×${h}`);
  }
});

test('broad colours go back to what they were, detail stays', () => {
  const [w, h] = [40, 30];
  const small = flat(w, h, [120, 100, 80, 255]);
  const big = flat(w * 4, h * 4, [100, 100, 95, 255]);
  // Fine stripes, darker overall than the picture was
  for (let i = 0; i < big.length; i += 4) big[i]! += (i / 4) % 2 ? 20 : -20;
  holdColours(big, small, w, h);
  const at = (60 * w * 4 + 80) * 4;
  assert.deepEqual([...big.slice(at, at + 3)], [100, 100, 80]);
  assert.deepEqual([...big.slice(at + 4, at + 7)], [140, 100, 80]);
});

test('finished pieces have the right size and keep clear parts clear', () => {
  const small = flat(20, 10, [10, 20, 30, 255]);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) small[(y * 20 + x) * 4 + 3] = 0;
  const [p] = cutUp(20, 10, 64);
  const big = flat(80, 40, [10, 20, 30, 255]);
  for (const times of [2, 4] as const) {
    const f = finish(big, small, p!, times);
    assert.deepEqual([f.width, f.height, f.data.length], [20 * times, 10 * times, 200 * times * times * 4]);
    assert.deepEqual([...f.data.slice(0, 4)], [10, 20, 30, 0]);
    assert.equal(f.data.at(-1), 255);
  }
});

test('a solid picture stays solid, whatever the network leaves in the fourth value', () => {
  const [p] = cutUp(20, 10, 64);
  for (const times of [2, 4] as const) {
    const { data } = finish(flat(80, 40, [10, 20, 30, 0]), flat(20, 10, [10, 20, 30, 255]), p!, times);
    for (let i = 3; i < data.length; i += 4) assert.equal(data[i], 255);
  }
});

test('clear pixels take the colour next to them', () => {
  const d = flat(9, 1, [200, 50, 20, 255]);
  d.set([0, 0, 0, 0], 4 * 4);
  d.set([0, 0, 0, 0], 5 * 4);
  assert.equal(fillClear(d, 9, 1), true);
  assert.deepEqual([...d.slice(16, 24)], [200, 50, 20, 0, 200, 50, 20, 0]);
  assert.equal(fillClear(flat(4, 4, [1, 2, 3, 255]), 4, 4), false);
});

test('looks at the subject, not at the busy edge', () => {
  const [w, h] = [120, 90];
  const d = flat(w, h, [100, 100, 100, 255]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (y > 78 || (x > 50 && x < 75 && y > 30 && y < 55)) d[(y * w + x) * 4 + 1] = (x + y) % 3 ? 100 : 180;
  const { x, y } = busiest(d, w, h);
  assert.ok(Math.abs(x - 0.5) < 0.15 && Math.abs(y - 0.47) < 0.15, `${x}, ${y}`);
});

test('the network draws a sharp edge and leaves colours alone', async () => {
  assert.throws(() => readNetwork(new Uint8Array(10)));
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(toOnnx(readNetwork(readFileSync('public/models/general-x4v3-1.bin'))));
  // A soft edge between two greys
  const n = 48;
  const small = flat(n, n, [60, 60, 60, 255]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = 60 + 140 / (1 + Math.exp((24 - x) / 0.9));
    small.set([v, v, v], (y * n + x) * 4);
  }
  const part = takeOut(small, n, cutUp(n, n, 256)[0]!);
  const input = Float32Array.from({ length: 3 * n * n }, (_, i) => part[(i % (n * n)) * 4]! / 255);
  const out = (await session.run({ in: new ort.Tensor('float32', input, [1, 3, n, n]) })).out!;
  assert.deepEqual(out.dims, [1, 3, n * 4, n * 4]);
  const row = Array.from({ length: n * 4 }, (_, x) => (out.data as Float32Array)[96 * n * 4 + x]! * 255);
  assert.ok(Math.abs(row[40]! - 60) < 6 && Math.abs(row[150]! - 200) < 6, `${row[40]}, ${row[150]}`);
  const width = row.filter((v) => v > 80 && v < 180).length;
  // Between the two greys the enlarged original needs about 13 pixels
  assert.ok(width <= 7, `the edge is ${width} pixels wide`);
});
