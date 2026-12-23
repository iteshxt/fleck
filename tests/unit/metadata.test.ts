import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32, listMetadata, sniff, stripImage } from '../../src/engine/metadata/metadata.ts';

const text = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]));
const u32 = (n: number) => Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n);

function chunk(type: string, body: Uint8Array): Uint8Array {
  const named = join(text(type), body);
  return join(u32(body.length), named, u32(crc32(named)));
}
const png = (...chunks: Uint8Array[]) => join(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10), ...chunks);
const header = chunk('IHDR', Uint8Array.of(0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0));
const pixels = chunk('IDAT', Uint8Array.of(0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0, 0, 3, 1, 1, 0));
const end = chunk('IEND', new Uint8Array());

test('removes content credentials and text from a PNG and keeps the picture data', () => {
  const dirty = png(header, chunk('caBX', text('jumb c2pa manifest')), chunk('tEXt', text('Software\0Google')), pixels, end);
  const { bytes, removed } = stripImage(dirty);
  assert.deepEqual([...bytes], [...png(header, pixels, end)]);
  assert.equal(removed.length, 2);
  assert.equal(listMetadata(bytes).length, 0);
});

test('removes EXIF and content credentials from a JPEG', () => {
  const segment = (marker: number, body: Uint8Array) => join(Uint8Array.of(0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255), body);
  const scan = Uint8Array.of(0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9);
  const dirty = join(Uint8Array.of(0xff, 0xd8), segment(0xe1, text('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>')), segment(0xeb, text('JP\0\x01\0\0\0\x01jumb c2pa')), scan);
  const out = String.fromCharCode(...stripImage(dirty).bytes);
  assert.ok(!out.includes('xmpmeta') && !out.includes('c2pa'));
  assert.ok(out.endsWith(String.fromCharCode(...scan)));
});

test('recognises files by content, not by name', () => {
  assert.equal(sniff(png(header)), 'png');
  assert.equal(sniff(text('not a picture')), null);
});
