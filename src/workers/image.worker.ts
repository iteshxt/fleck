import { removeLogo } from '../engine/image/engine.ts';
import { sniff, stripImage } from '../engine/metadata/metadata.ts';
import { JobError, serve } from './protocol.ts';

const TYPES = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;

/** A canvas that really holds pixels: over its size limit, Safari draws nothing instead of failing. */
function workingContext(width: number, height: number): OffscreenCanvasRenderingContext2D {
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  ctx?.fillRect(width - 1, height - 1, 1, 1);
  if (ctx?.getImageData(width - 1, height - 1, 1, 1).data[3] !== 255) throw new JobError('too-large', `No canvas at ${width}x${height}`);
  ctx.clearRect(width - 1, height - 1, 1, 1);
  return ctx;
}

serve(async ({ file, maxPixels }, report) => {
  report.step('read');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (kind === null || kind === 'mp4') throw new JobError('unreadable', 'Not a PNG, JPEG or WebP');
  const type = TYPES[kind];
  // The type comes from the content: files are often named .png but hold a JPEG
  const bitmap = await createImageBitmap(new Blob([bytes], { type }), { premultiplyAlpha: 'none' }).catch(() => {
    throw new JobError('unreadable');
  });
  const { width, height } = bitmap;
  if (width * height > maxPixels) throw new JobError('too-large', `${width}x${height}`);
  const ctx = workingContext(width, height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const image = ctx.getImageData(0, 0, width, height);

  report.step('remove');
  const { pixels, found, box } = removeLogo(image.data, width, height);

  report.step('save');
  if (!found) return { blob: new Blob([stripImage(bytes).bytes], { type }), found, box, width, height };
  ctx.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  // Safari cannot write WebP and returns a PNG, so callers must go by blob.type
  const blob = await ctx.canvas.convertToBlob({ type, quality: 0.95 });
  return { blob, found, box, width, height };
});
