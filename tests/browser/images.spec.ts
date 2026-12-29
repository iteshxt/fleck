import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';

/** Draws a detailed picture in the browser and hands it to the page as a file. */
async function picture(page: Page, name: string, type: string, width: number, height: number, clear = false) {
  const bytes = await page.evaluate(async ([type, width, height, clear]) => {
    const c = new OffscreenCanvas(width, height);
    const ctx = c.getContext('2d')!;
    if (!clear) ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 3000; i++) {
      ctx.fillStyle = `hsl(${(i * 47) % 360} 70% ${20 + ((i * 13) % 60)}%)`;
      ctx.fillRect((i * 7919) % (clear ? width / 2 : width), (i * 104729) % height, 5 + (i % 40), 5 + (i % 23));
    }
    return [...new Uint8Array(await (await c.convertToBlob({ type, quality: 0.95 })).arrayBuffer())];
  }, [type, width, height, clear] as const);
  return { name, mimeType: type, buffer: Buffer.from(bytes) };
}
const input = 'input[type=file]';
const result = (page: Page) => page.locator('p[role=status]');
const download = async (page: Page, button: RegExp) => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
};
/** Opens a saved file in the browser again. */
const open = (page: Page, bytes: Buffer, x = 0, y = 0) =>
  page.evaluate(async ([list, x, y]) => {
    const b = await createImageBitmap(new Blob([new Uint8Array(list)]));
    const ctx = new OffscreenCanvas(b.width, b.height).getContext('2d')!;
    ctx.drawImage(b, 0, 0);
    return { width: b.width, height: b.height, pixel: [...ctx.getImageData(x, y, 1, 1).data] };
  }, [[...bytes], x, y] as const);

test.beforeEach(async ({ page }) => {
  await page.goto('/images');
  await expect(page.getByRole('slider', { name: 'Size of the picture' })).toBeVisible();
});

test('turns a PNG into a JPG under 200 KB, without asking the network', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'holiday.png', 'image/png', 1600, 1200));
  await expect(page.getByLabel('Width in pixels')).toHaveValue('1600');
  const asked: string[] = [];
  page.on('request', (r) => !r.url().startsWith('blob:') && asked.push(r.url()));
  await page.getByRole('radio', { name: 'JPG' }).check({ force: true });
  await page.getByLabel('Largest file size in KB').fill('200');
  await expect(page.getByRole('button', { name: 'Download JPG' })).toBeEnabled();
  const { name, bytes } = await download(page, /Download JPG/);
  expect(bytes.length).toBeLessThanOrEqual(200_000);
  expect(bytes.length).toBeGreaterThan(120_000);
  expect([...bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  const { width, height } = await open(page, bytes);
  expect(name).toBe(`holiday-${width}x${height}.jpg`);
  expect(asked).toEqual([]);
});

test('resizes by typing, by keyboard and by pulling the corner', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'a.jpg', 'image/jpeg', 1200, 800));
  const width = page.getByLabel('Width in pixels');
  const height = page.getByLabel('Height in pixels');
  await expect(width).toHaveValue('1200');
  await width.fill('600');
  await expect(height).toHaveValue('400');
  const corner = page.getByRole('slider', { name: 'Size of the picture' });
  await corner.press('ArrowLeft');
  await expect(width).toHaveValue('588');
  await page.waitForTimeout(400);
  const box = (await corner.boundingBox())!;
  await page.mouse.move(box.x + 24, box.y + 24);
  await page.mouse.down();
  await page.mouse.move(box.x - 20, box.y - 5, { steps: 5 });
  await page.mouse.up();
  const now = Number(await width.inputValue());
  expect(now).toBeLessThan(570);
  expect(Math.abs(Number(await height.inputValue()) - (now * 2) / 3)).toBeLessThan(1);
  await expect(page.getByRole('button', { name: 'Download JPG' })).toBeEnabled();
  const saved = await open(page, (await download(page, /Download JPG/)).bytes);
  expect(saved.width).toBe(now);
});

test('makes a picture larger when the corner is pulled past its size', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'a.jpg', 'image/jpeg', 600, 400));
  const width = page.getByLabel('Width in pixels');
  await expect(width).toHaveValue('600');
  await page.waitForTimeout(400);
  const box = (await page.getByRole('slider', { name: 'Size of the picture' }).boundingBox())!;
  await page.mouse.move(box.x + 24, box.y + 24);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 60, { steps: 6 });
  await page.mouse.up();
  const now = Number(await width.inputValue());
  expect(now).toBeGreaterThan(680);
  expect(Math.abs(Number(await page.getByLabel('Height in pixels').inputValue()) - (now * 2) / 3)).toBeLessThan(1);
  await expect(page.getByRole('button', { name: 'Download JPG' })).toBeEnabled();
  expect((await open(page, (await download(page, /Download JPG/)).bytes)).width).toBe(now);
});

test('takes any percentage, and only as large as the device can make', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'a.jpg', 'image/jpeg', 2000, 1800));
  const width = page.getByLabel('Width in pixels');
  await expect(width).toHaveValue('2000');
  const menu = page.getByRole('button', { name: /^Percent of the original/ });
  await menu.click();
  await expect(page.getByRole('button', { name: '400%' })).toBeDisabled();
  await page.getByLabel('Custom percentage').fill('85');
  await expect(width).toHaveValue('1700');
  await page.getByLabel('Custom percentage').press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(menu).toHaveText('85%');
  await expect(menu).toBeFocused();
  await menu.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await menu.click();
  await page.getByRole('button', { name: '150%' }).click();
  await expect(width).toHaveValue('3000');
  await expect(page.getByRole('button', { name: 'Download JPG' })).toBeEnabled({ timeout: 20_000 });
  expect(await open(page, (await download(page, /Download JPG/)).bytes)).toMatchObject({ width: 3000, height: 2700 });
});

test('crops instead of stretching when the shape is let go', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'a.jpg', 'image/jpeg', 1200, 800));
  await expect(page.getByLabel('Width in pixels')).toHaveValue('1200');
  await page.getByLabel('Keep the shape').uncheck();
  await page.getByLabel('Width in pixels').fill('500');
  await page.getByLabel('Height in pixels').fill('500');
  await expect(result(page)).toContainText('was');
  expect(await open(page, (await download(page, /Download JPG/)).bytes)).toMatchObject({ width: 500, height: 500 });
});

test('fills clear parts of a PNG when it becomes a JPG', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'logo.png', 'image/png', 400, 300, true));
  await expect(page.getByRole('radio', { name: 'PNG' })).toBeChecked();
  await page.getByRole('radio', { name: 'JPG' }).check({ force: true });
  await page.getByLabel('behind clear parts').fill('#ff0000');
  await expect(page.getByRole('button', { name: 'Download JPG' })).toBeEnabled();
  const { pixel } = await open(page, (await download(page, /Download JPG/)).bytes, 390, 150);
  expect(pixel[0]).toBeGreaterThan(240);
  expect(pixel[1]).toBeLessThan(12);
});

test('leaves location data out', async ({ page }) => {
  const plain = await picture(page, 'phone.jpg', 'image/jpeg', 300, 200);
  const exif = Buffer.concat([Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\0\0\0\0\0', 'latin1'), Buffer.from('GPS 12.345 67.890')]);
  const head = Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255]);
  const buffer = Buffer.concat([plain.buffer.subarray(0, 2), head, exif, plain.buffer.subarray(2)]);
  await page.setInputFiles(input, { ...plain, buffer });
  await expect(page.getByRole('button', { name: 'Download JPG' })).toBeEnabled();
  const { bytes } = await download(page, /Download JPG/);
  expect(bytes.includes('GPS')).toBe(false);
  expect(bytes.includes('Exif')).toBe(false);
  expect(bytes.length).toBeLessThanOrEqual(buffer.length);
});

test('gives several images the same settings and packs them', async ({ page }) => {
  await page.setInputFiles(input, [
    await picture(page, 'one.jpg', 'image/jpeg', 1000, 500),
    await picture(page, 'two.png', 'image/png', 600, 900),
    await picture(page, 'three.webp', 'image/webp', 800, 800),
  ]);
  await expect(page.getByLabel('Width in pixels')).toHaveValue('1000');
  await page.getByRole('radio', { name: 'WebP' }).check({ force: true });
  await page.getByRole('button', { name: /^Percent of the original/ }).click();
  await page.getByRole('button', { name: '50%', exact: true }).click();
  const { bytes } = await download(page, /Download all 3/);
  expect(Object.keys(unzipSync(bytes)).sort()).toEqual(['one-500x250.webp', 'three-400x400.webp', 'two-300x450.webp']);
});

test('says what is wrong with a broken file, and starts again when it is taken off', async ({ page }) => {
  await page.setInputFiles(input, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await expect(result(page)).toHaveText('This file could not be opened. Try a JPG, PNG or WebP.');
  await expect(page.getByRole('button', { name: /Download/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Take broken.png off the mat' }).click();
  await expect(page.getByRole('button', { name: 'Choose images' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Size of the picture' })).toBeVisible();
});

test('the mat fills the window exactly', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones scroll');
  for (const [width, height] of [[1920, 961], [1536, 730], [1366, 625], [2560, 1300]] as const) {
    await page.setViewportSize({ width, height });
    const sizes = await page.evaluate(() => [document.querySelector('main section')!.getBoundingClientRect().height, document.documentElement.scrollWidth - innerWidth]);
    expect(sizes, `${width}x${height}`).toEqual([height, expect.any(Number)]);
    expect(sizes[1]).toBeLessThanOrEqual(0);
  }
});
