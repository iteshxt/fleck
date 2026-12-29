// Takes files from one page to another. They stay in memory: both lists live outside the pages, and moving between
// pages doesn't load the site again.
import { bench } from './bench';
import { cutout } from './cutout';
import { kindOf, queue } from './jobs';
import type { Tool } from './tools';
import { upscale } from './upscale';

/** Which tools can work with these files. */
export function toolsFor(files: readonly File[]): Tool['id'][] {
  const fits: Tool['id'][] = [];
  if (files.some((f) => kindOf(f))) fits.push('logo');
  if (files.some(isPicture)) fits.push('images');
  if (files.some((f) => isPicture(f) || isVideo(f))) fits.push('background');
  if (files.some(isPicture)) fits.push('ai-upscaler');
  return fits;
}
export const isPicture = (f: File) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|hei[cf])$/i.test(f.name);
export const isVideo = (f: File) => kindOf(f) === 'video';

/** Puts the files into a tool. The caller opens its page. With `start` the tool begins, because its button was already pressed. */
export function handOver(files: File[], tool: Tool['id'], start = false): void {
  if (tool === 'logo') {
    queue.add(files);
    if (start) queue.start();
  }
  if (tool === 'background') cutout.add(files, start);
  if (tool === 'ai-upscaler') upscale.add(files, start);
  if (tool === 'images') {
    bench.clear();
    bench.add(files);
  }
}
