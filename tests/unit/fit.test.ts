import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centred, cropFor, detent, fromRule, mostTimes, moveEdges, partFor, rulerStep, sayBytes, squeeze, targetSize, toRule, type Size } from '../../src/lib/fit.ts';

/** Stands in for an encoder: bytes grow with pixels and quality. */
const encoder = (perPixel: number, lossy = true) => {
  const calls: (Size & { q: number })[] = [];
  const encode = async (s: Size, q: number) => {
    calls.push({ ...s, q });
    return { size: Math.round(s.width * s.height * perPixel * (lossy ? q ** 2 : 1)) + 200 };
  };
  return { encode, calls };
};
const PICTURE = { width: 2000, height: 1500 };

test('works out the new size and keeps the shape', () => {
  assert.deepEqual(targetSize(PICTURE, { kind: 'percent', value: 50 }), { width: 1000, height: 750 });
  assert.deepEqual(targetSize(PICTURE, { kind: 'width', px: 1080 }), { width: 1080, height: 810 });
  assert.deepEqual(targetSize(PICTURE, { kind: 'height', px: 300 }), { width: 400, height: 300 });
  assert.deepEqual(targetSize({ width: 3000, height: 2 }, { kind: 'percent', value: 10 }), { width: 300, height: 1 });
});

test('knows how far a picture can be enlarged', () => {
  assert.equal(mostTimes({ width: 1000, height: 1000 }, 16e6), 4);
  assert.equal(mostTimes({ width: 6000, height: 100 }, 40e6), 2);
  assert.equal(mostTimes({ width: 8000, height: 6000 }, 40e6), 1);
});

test('crops from the middle instead of stretching', () => {
  assert.deepEqual(cropFor(PICTURE, { width: 600, height: 600 }), { x: 250, y: 0, width: 1500, height: 1500 });
  assert.deepEqual(cropFor({ width: 1001, height: 667 }, { width: 500, height: 333 }), { x: 0, y: 0, width: 1001, height: 667 });
});

test('reads the size of browser images, whose width is not a field of their own', () => {
  class Bitmap { get width() { return 800; } get height() { return 600; } }
  assert.deepEqual(cropFor(new Bitmap(), { width: 400, height: 300 }), { x: 0, y: 0, width: 800, height: 600 });
});

test('keeps only the part that was chosen', () => {
  const crop = { x: 400, y: 100, width: 800, height: 600 };
  assert.deepEqual(partFor(PICTURE, crop, { width: 400, height: 300 }), crop);
  assert.deepEqual(partFor(PICTURE, crop, { width: 300, height: 300 }), { x: 500, y: 100, width: 600, height: 600 });
  assert.deepEqual(partFor(PICTURE, null, { width: 1000, height: 750 }), { x: 0, y: 0, ...PICTURE });
});

test('cuts to common shapes from the middle', () => {
  assert.deepEqual(centred(PICTURE, 1), { x: 250, y: 0, width: 1500, height: 1500 });
  assert.deepEqual(centred(PICTURE, 16 / 9), { x: 0, y: 187, width: 2000, height: 1125 });
  assert.equal(centred(PICTURE, 4 / 3), null);
});

test('moves only the edges that are pulled, and never past the picture', () => {
  const all = { x: 0, y: 0, ...PICTURE };
  assert.deepEqual(moveEdges(all, ['left'], 300, 50, PICTURE), { x: 300, y: 0, width: 1700, height: 1500 });
  assert.deepEqual(moveEdges(all, ['right', 'bottom'], -500, -500, PICTURE), { x: 0, y: 0, width: 1500, height: 1000 });
  assert.deepEqual(moveEdges({ x: 300, y: 0, width: 1700, height: 1500 }, ['left'], -900, 0, PICTURE), all);
  assert.deepEqual(moveEdges(all, ['top'], 0, 9000, PICTURE), { x: 0, y: 1484, width: 2000, height: 16 });
});

test('leaves a file alone that already fits', async () => {
  const { encode, calls } = encoder(0.1);
  const r = await squeeze(encode, PICTURE, 500_000, true);
  assert.ok(r && r.quality === 0.92 && !r.shrunk);
  assert.equal(calls.length, 1);
});

test('lowers the quality first and keeps the pixels', async () => {
  const { encode } = encoder(0.3);
  const r = await squeeze(encode, PICTURE, 400_000, true);
  assert.ok(r && !r.shrunk && r.file.size <= 400_000);
  assert.ok(r.file.size > 380_000, 'it should use the room it has');
});

test('takes away pixels only when quality is not enough', async () => {
  const { encode } = encoder(1);
  const r = await squeeze(encode, PICTURE, 100_000, true);
  assert.ok(r && r.shrunk && r.file.size <= 100_000 && r.quality! >= 0.6);
  assert.ok(Math.abs(r.width / r.height - 4 / 3) < 0.01);
});

test('can only shrink a PNG', async () => {
  const { encode } = encoder(1, false);
  const r = await squeeze(encode, PICTURE, 300_000, false);
  assert.ok(r && r.shrunk && r.quality === null && r.file.size <= 300_000 && r.file.size > 200_000);
});

test('admits when nothing fits', async () => {
  assert.equal(await squeeze(async () => ({ size: 900 }), PICTURE, 100, true), null);
});

test('catches at a stop, then lets go without a jump', () => {
  const at = (v: number) => detent(v, [0, 100], 4, 10);
  assert.equal(at(3), 0);
  assert.equal(at(-4), 0);
  assert.equal(at(97), 100);
  assert.equal(at(50), 50);
  assert.equal(at(10), 10);
  let before = at(-20);
  for (let v = -20; v <= 120; v += 0.1) {
    const now = at(v);
    assert.ok(now >= before && now - before < 0.2, `a jump at ${v.toFixed(1)}`);
    before = now;
  }
});

test('writes sizes and rulers people can read', () => {
  assert.equal(sayBytes(183_640), '184 KB');
  assert.equal(sayBytes(4_200), '4.2 KB');
  assert.equal(sayBytes(999_900), '1.0 MB');
  assert.equal(rulerStep(0.5, 44), 100);
  assert.equal(rulerStep(0.2, 44), 500);
  assert.equal(fromRule(toRule(200_000)), 200_000);
  assert.equal(fromRule(0), 10_000);
});
