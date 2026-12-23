import assert from 'node:assert/strict';
import { test } from 'node:test';
import { removeLogo } from '../../src/engine/image/engine.ts';
import { addLogo, makeScene, type Picture, type Scene } from './pictures.ts';

const SCENES: Scene[] = ['dark', 'bright', 'gradient', 'texture'];

function differences(a: Uint8ClampedArray, b: Uint8ClampedArray, p: Picture, box: { x: number; y: number; width: number; height: number }) {
  let inside = 0;
  let outside = 0;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const within = x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
      for (let c = 0; c < 4; c++) {
        const d = Math.abs(a[(y * p.width + x) * 4 + c]! - b[(y * p.width + x) * 4 + c]!);
        if (within) inside = Math.max(inside, d);
        else outside = Math.max(outside, d);
      }
    }
  }
  return { inside, outside };
}

for (const scene of SCENES) {
  for (const [size, width, height] of [[96, 1400, 1100], [48, 1000, 760]] as const) {
    test(`removes a ${size}px logo from a ${scene} picture`, () => {
      const clean = makeScene(scene, width, height, size);
      const marked = addLogo(clean, size);
      const r = removeLogo(marked.data, width, height);
      assert.equal(r.found, true);
      const margin = (size * 2) / 3;
      assert.deepEqual(r.box, { x: width - margin - size, y: height - margin - size, width: size, height: size });
      const d = differences(r.pixels, clean.data, clean, r.box!);
      assert.equal(d.outside, 0, 'nothing outside the logo box may change');
      assert.ok(d.inside <= 2, `largest error inside the box was ${d.inside}`);
    });
  }

  test(`leaves a ${scene} picture without a logo alone`, () => {
    const p = makeScene(scene, 1200, 900, 7);
    const r = removeLogo(p.data, p.width, p.height);
    assert.equal(r.found, false);
    assert.equal(r.pixels, p.data);
  });
}

test('finds the logo after the picture was cropped', () => {
  const marked = addLogo(makeScene('texture', 1500, 1200, 3));
  const width = 1200;
  const height = 1000;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) data.set(marked.data.subarray(((y + 180) * 1500 + 270) * 4, ((y + 180) * 1500 + 270 + width) * 4), y * width * 4);
  const r = removeLogo(data, width, height);
  assert.equal(r.found, true);
  assert.equal(r.box?.x, 1500 - 160 - 270);
  assert.equal(r.box?.y, 1200 - 160 - 180);
});

test('does not modify its input', () => {
  const marked = addLogo(makeScene('gradient', 1200, 900));
  const copy = marked.data.slice();
  removeLogo(marked.data, marked.width, marked.height);
  assert.deepEqual(marked.data, copy);
});
