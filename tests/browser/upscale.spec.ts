import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const pick = (page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) => page.locator('input[type=file]').first().setInputFiles(file);
/** Nothing happens before this is pressed. */
const begin = (page: Page) => page.getByRole('button', { name: 'Upscale it' }).click();
const ready = (page: Page) => expect(page.getByRole('button', { name: 'Download' })).toBeVisible({ timeout: 45_000 });
const download = async (page: Page) => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
};
/** A picture drawn in the page, as a PNG. */
const drawn = async (page: Page, w: number, h: number) =>
  Buffer.from(await page.evaluate(async ([w, h]) => {
    const ctx = new OffscreenCanvas(w, h).getContext('2d')!;
    ctx.fillStyle = '#c33';
    ctx.fillRect(w / 2, 0, w / 2, h);
    return [...new Uint8Array(await (await ctx.canvas.convertToBlob()).arrayBuffer())];
  }, [w, h] as const));

test('enlarges the guinea pig as the example shows, without asking anyone else', async ({ page }) => {
  const errors: string[] = [];
  const asked: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.context().on('request', (r) => asked.push(r.url()));
  await page.goto('/ai-upscaler');
  await page.getByRole('button', { name: 'Sharpen the guinea pig' }).click();
  await ready(page);
  await expect(page.getByText('544 × 306 becomes 2176 × 1224')).toBeVisible();
  const { name, bytes } = await download(page);
  expect(name).toBe('guinea-pig-fleck.jpg');
  // The example on the page is this very result, so the two have to agree
  const far = await page.evaluate(async (list) => {
    // The example is kept a little smaller, so both are compared at the same size
    const pixels = async (b: Blob) => {
      const p = await createImageBitmap(b);
      const ctx = new OffscreenCanvas(816, 459).getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(p, 0, 0, 816, 459);
      return Object.assign(ctx.getImageData(0, 0, 816, 459), { full: [p.width, p.height] });
    };
    const [a, b] = [await pixels(new Blob([new Uint8Array(list)])), await pixels(await (await fetch('/creation-large.webp')).blob())];
    let sum = 0;
    for (let i = 0; i < a.data.length; i++) sum += Math.abs(a.data[i]! - b.data[i]!);
    return { full: a.full, off: sum / a.data.length };
  }, [...bytes]);
  expect(far.full).toEqual([2176, 1224]);
  expect(far.off).toBeLessThan(3);
  expect(asked.filter((u) => !/^(http:\/\/127\.0\.0\.1:4310|blob:http:\/\/127\.0\.0\.1:4310|data:)/.test(u))).toEqual([]);
  expect(errors).toEqual([]);
});

test('keeps clear parts clear, at the size that was chosen', async ({ page }) => {
  await page.goto('/ai-upscaler');
  await pick(page, { name: 'sticker.png', mimeType: 'image/png', buffer: await drawn(page, 60, 40) });
  await begin(page);
  await ready(page);
  await page.getByRole('button', { name: /^Size/ }).click();
  await page.getByRole('button', { name: /^2 times/ }).click();
  await expect(page.getByText('60 × 40 becomes 120 × 80')).toBeVisible();
  const { name, bytes } = await download(page);
  expect(name).toBe('sticker-fleck.png');
  const found = await page.evaluate(async (list) => {
    const p = await createImageBitmap(new Blob([new Uint8Array(list)]));
    const ctx = new OffscreenCanvas(p.width, p.height).getContext('2d')!;
    ctx.drawImage(p, 0, 0);
    return { size: [p.width, p.height], left: [...ctx.getImageData(20, 40, 1, 1).data], right: [...ctx.getImageData(100, 40, 1, 1).data] };
  }, [...bytes]);
  expect(found.size).toEqual([120, 80]);
  expect(found.left[3]).toBe(0);
  expect(found.right[3]).toBe(255);
  for (const [i, v] of [204, 51, 51].entries()) expect(Math.abs(found.right[i]! - v)).toBeLessThan(12);
});

test('the line and the view can be moved', async ({ page }) => {
  await page.goto('/ai-upscaler');
  await page.getByRole('button', { name: 'Sharpen the guinea pig' }).click();
  await ready(page);
  const line = page.getByRole('slider', { name: /before and after/ });
  await expect(line).toHaveAttribute('aria-valuenow', '50');
  await line.press('ArrowRight');
  await expect(line).toHaveAttribute('aria-valuenow', '55');
  const picture = page.getByRole('img', { name: /guinea-pig\.jpg at 2176 by 1224/ });
  // Both sides are there, the one before and the one after
  const solid = () => picture.evaluate((c: HTMLCanvasElement) => [0.2, 0.8].map((x) => c.getContext('2d')!.getImageData(c.width * x, c.height / 2, 1, 1).data[3]));
  await expect.poll(solid).toEqual([255, 255]);
  const look = () => picture.evaluate((c: HTMLCanvasElement) => c.toDataURL().length);
  const before = await look();
  expect(before).toBeGreaterThan(20_000);
  await page.getByRole('button', { name: 'Show it all' }).click();
  await expect(page.getByRole('button', { name: 'Look closer' })).toBeVisible();
  await expect.poll(look).not.toBe(before);
});

test('can be stopped and started again', async ({ page }) => {
  await page.goto('/ai-upscaler');
  await pick(page, 'public/lighthouse-clean.webp');
  await expect(page.getByText(/^1344 × 756 becomes (5376 × 3024|2688 × 1512)$/)).toBeVisible();
  await begin(page);
  await expect(page.getByText(/Drawing the detail/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText('Stopped.')).toBeVisible();
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(page.getByText(/Drawing the detail/)).toBeVisible({ timeout: 30_000 });
  // Another picture takes its place
  await page.getByRole('button', { name: 'Stop' }).click();
  await pick(page, { name: 'small.png', mimeType: 'image/png', buffer: await drawn(page, 40, 40) });
  await begin(page);
  await ready(page);
  await expect(page.getByText('40 × 40 becomes 160 × 160')).toBeVisible();
});

test('says so when a picture is large already or no picture at all', async ({ page }) => {
  await page.goto('/ai-upscaler');
  await pick(page, { name: 'large.png', mimeType: 'image/png', buffer: await drawn(page, 2600, 2000) });
  await expect(page.getByText(/already large: 2600 × 2000/)).toBeVisible();
  await pick(page, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await expect(page.getByText('This file could not be opened.')).toBeVisible();
});

test('takes a picture from the start page', async ({ page }) => {
  await page.goto('/');
  await pick(page, { name: 'from-start.png', mimeType: 'image/png', buffer: await drawn(page, 40, 30) });
  await page.getByRole('button', { name: 'Upscale with AI' }).click();
  await expect(page).toHaveURL(/\/ai-upscaler$/);
  await ready(page);
  await page.getByRole('button', { name: 'Resize or convert it' }).click();
  await expect(page.getByRole('img', { name: /from-start-fleck\.png at 160 by 120/ })).toBeVisible();
});
