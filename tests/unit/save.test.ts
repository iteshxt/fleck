import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unzipSync } from 'fflate';
import { cleanName, zipFiles } from '../../src/lib/save.ts';

test('names files after the original and the saved type', () => {
  assert.equal(cleanName('my.holiday.png', 'image/png'), 'my.holiday-fleck.png');
  assert.equal(cleanName('clip.mov', 'video/mp4'), 'clip-fleck.mp4');
  assert.equal(cleanName('art.webp', 'image/png'), 'art-fleck.png');
  assert.equal(cleanName('art-fleck.png', 'image/jpeg'), 'art-fleck.jpg', 'used twice, named once');
});

test('keeps files with the same name apart in a zip', async () => {
  const zip = await zipFiles([{ name: 'a.png', blob: new Blob(['one']) }, { name: 'a.png', blob: new Blob(['two']) }]);
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  assert.deepEqual(Object.keys(files), ['a.png', 'a-2.png']);
  assert.equal(new TextDecoder().decode(files['a-2.png']), 'two');
});
