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
/** Opens the card behind one of the words in the bar. */
const word = (page: Page, name: 'Size' | 'Format' | 'File size') => page.getByRole('button', { name: new RegExp(`^${name}:`) });
const pick = async (page: Page, format: 'JPG' | 'PNG' | 'WebP') => {
  await word(page, 'Format').click();
  await page.getByRole('dialog', { name: 'Format' }).getByRole('button', { name: new RegExp(`^${format}`) }).click();
};
/** Presses the button that makes them, and waits until they can be saved. */
const convert = async (page: Page) => {
  await page.getByRole('button', { name: /^Convert( all \d+)?$/ }).click();
  await expect(page.getByRole('button', { name: /^Download/ })).toBeEnabled({ timeout: 20_000 });
};
const said = (page: Page, size: string) => expect(word(page, 'Size')).toHaveText(size);
const result = (page: Page) => page.locator('p[role=status]').first();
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
  await said(page, '1600 × 1200');
  const asked: string[] = [];
  // The page's own examples further down may still be loading
  page.on('request', (r) => !/^blob:|\/limit-\d+\.jpg$/.test(r.url()) && asked.push(r.url()));
  await pick(page, 'JPG');
  await word(page, 'File size').click();
  await page.getByLabel('Largest file size in KB').fill('200');
  await page.keyboard.press('Enter');
  await expect(word(page, 'File size')).toHaveText('200 KB');
  await convert(page);
  const { name, bytes } = await download(page, /^Download, /);
  expect(bytes.length).toBeLessThanOrEqual(200_000);
  expect(bytes.length).toBeGreaterThan(120_000);
  expect([...bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  expect((await open(page, bytes)).width).toBeGreaterThan(0);
  expect(name).toBe('holiday-fleck.jpg');
  expect(asked).toEqual([]);
});

test('resizes by typing, by keyboard and by pulling the corner', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'a.jpg', 'image/jpeg', 1200, 800));
  await said(page, '1200 × 800');
  await word(page, 'Size').click();
  await page.getByLabel('Width in pixels').fill('600');
  await said(page, '600 × 400');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const corner = page.getByRole('slider', { name: 'Size of the picture' });
  await corner.press('ArrowLeft');
  await said(page, '588 × 392');
  await page.waitForTimeout(400);
  const box = (await corner.boundingBox())!;
  await page.mouse.move(box.x + 28, box.y + 28);
  await page.mouse.down();
  await page.mouse.move(box.x - 16, box.y - 1, { steps: 5 });
  await page.mouse.up();
  const [width, height] = (await word(page, 'Size').innerText()).split(' × ').map(Number) as [number, number];
  expect(width).toBeLessThan(570);
  expect(Math.abs(height - (width * 2) / 3)).toBeLessThan(1);
  await convert(page);
  const saved = await open(page, (await download(page, /^Download, /)).bytes);
  expect(saved.width).toBe(width);
});

test('makes a picture larger when the corner is pulled past its size', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'a.jpg', 'image/jpeg', 600, 400));
  await said(page, '600 × 400');
  await page.waitForTimeout(400);
  const box = (await page.getByRole('slider', { name: 'Size of the picture' }).boundingBox())!;
  await page.mouse.move(box.x + 28, box.y + 28);
  await page.mouse.down();
  await page.mouse.move(box.x + 64, box.y + 64, { steps: 6 });
  await page.mouse.up();
  const [width, height] = (await word(page, 'Size').innerText()).split(' × ').map(Number) as [number, number];
  expect(width).toBeGreaterThan(680);
  expect(Math.abs(height - (width * 2) / 3)).toBeLessThan(1);
  await convert(page);
  expect((await open(page, (await download(page, /^Download, /)).bytes)).width).toBe(width);
});

test('takes any percentage, and only as large as the device can make', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'a.jpg', 'image/jpeg', 2000, 1800));
  await said(page, '2000 × 1800');
  const size = word(page, 'Size');
  await size.click();
  await expect(page.getByRole('button', { name: '400%' })).toBeDisabled();
  await page.getByLabel('Percent of the original').fill('85');
  await said(page, '1700 × 1530');
  await page.getByLabel('Percent of the original').press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(size).toBeFocused();
  await size.press('Enter');
  await page.getByLabel('Percent of the original').fill('150');
  await said(page, '3000 × 2700');
  await page.getByRole('heading', { level: 1 }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await convert(page);
  expect(await open(page, (await download(page, /^Download, /)).bytes)).toMatchObject({ width: 3000, height: 2700 });
});

test('crops instead of stretching when the shape is let go', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'a.jpg', 'image/jpeg', 1200, 800));
  await said(page, '1200 × 800');
  await word(page, 'Size').click();
  await page.getByLabel('Keep the shape').uncheck();
  await page.getByLabel('Width in pixels').fill('500');
  await page.getByLabel('Height in pixels').fill('500');
  await said(page, '500 × 500');
  await page.keyboard.press('Escape');
  await convert(page);
  expect(await open(page, (await download(page, /^Download, /)).bytes)).toMatchObject({ width: 500, height: 500 });
});

/** Pulls something on the mat by so many screen pixels. */
async function pull(page: Page, name: string, dx: number, dy: number) {
  await page.waitForTimeout(400);
  const box = (await page.getByRole('slider', { name, exact: true }).boundingBox())!;
  // Away from the middle, because the whole side has to work
  const [x, y] = [box.x + box.width * (box.width > 40 ? 0.3 : 0.5), box.y + box.height * (box.height > 40 ? 0.3 : 0.5)];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}
/** Left third red, the rest blue. */
const flag = async (page: Page, name: string) => {
  const bytes = await page.evaluate(async () => {
    const c = new OffscreenCanvas(1200, 800);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#00f';
    ctx.fillRect(0, 0, 1200, 800);
    ctx.fillStyle = '#f00';
    ctx.fillRect(0, 0, 400, 800);
    return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
  });
  return { name, mimeType: 'image/png', buffer: Buffer.from(bytes) };
};

test('crops by pulling an edge, and brings the picture back', async ({ page }) => {
  await page.setInputFiles(input, await flag(page, 'flag.png'));
  await said(page, '1200 × 800');
  const picture = (await page.getByRole('img', { name: /flag\.png/ }).boundingBox())!;
  await pull(page, 'Left edge', picture.width / 2, 0);
  const [width, height] = (await word(page, 'Size').innerText()).split(' × ').map(Number) as [number, number];
  expect(Math.abs(width - 600)).toBeLessThan(8);
  expect(height).toBe(800);
  await convert(page);
  const saved = await open(page, (await download(page, /^Download, /)).bytes, 2, 400);
  expect(saved).toMatchObject({ width, height: 800, pixel: [0, 0, 255, 255] });
  await page.getByRole('button', { name: 'Undo the crop' }).click();
  await said(page, '1200 × 800');
  await convert(page);
  expect((await open(page, (await download(page, /^Download, /)).bytes, 2, 400)).pixel).toEqual([255, 0, 0, 255]);
});

test('keeps the scale when a resized picture is cropped', async ({ page }) => {
  await page.setInputFiles(input, await flag(page, 'flag.png'));
  await word(page, 'Size').click();
  await page.getByLabel('Width in pixels').fill('600');
  await page.keyboard.press('Escape');
  await said(page, '600 × 400');
  await page.getByRole('slider', { name: 'Bottom edge' }).press('Shift+ArrowUp');
  await said(page, '600 × 360');
  await page.getByRole('slider', { name: 'Right edge' }).press('Shift+ArrowLeft');
  await said(page, '540 × 360');
});

test('the corner and the sliders catch at their marks', async ({ page }) => {
  await page.setInputFiles(input, await flag(page, 'flag.png'));
  await said(page, '1200 × 800');
  // A small slip leaves the original size alone, a real pull doesn't
  await pull(page, 'Size of the picture', -7, -4);
  await said(page, '1200 × 800');
  await pull(page, 'Size of the picture', -60, -40);
  await expect(word(page, 'Size')).not.toHaveText('1200 × 800');

  await word(page, 'Size').click();
  const slider = page.getByRole('slider', { name: 'Size compared with the original' });
  const box = (await slider.boundingBox())!;
  const at = (percent: number) => box.x + 16 + (box.width - 32) * ((Math.log2(percent / 100) + 2) / 4);
  await page.mouse.move(at(75), box.y + box.height / 2);
  await page.mouse.down();
  for (const [near, exact] of [[52, 50], [97, 100], [205, 200]] as const) {
    await page.mouse.move(at(near), box.y + box.height / 2, { steps: 4 });
    await expect(slider).toHaveAttribute('aria-valuetext', `${exact}%`);
  }
  await page.mouse.move(at(145), box.y + box.height / 2, { steps: 4 });
  await expect(slider).toHaveAttribute('aria-valuetext', /^14[3-7]%$/);
  await page.mouse.up();
  // Arrow keys are not held back
  await page.getByRole('button', { name: 'Original', exact: true }).click();
  await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', '101%');
});

test('crops a whole set to a common shape, and one of them by hand', async ({ page }) => {
  await page.setInputFiles(input, [await flag(page, 'one.png'), await picture(page, 'two.png', 'image/png', 500, 900)]);
  await word(page, 'Size').click();
  await page.getByRole('button', { name: 'Square' }).click();
  await expect(page.getByRole('button', { name: 'Square' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.getByRole('slider', { name: 'Top edge' }).press('Shift+ArrowDown');
  await convert(page);
  const files = unzipSync((await download(page, /Download all 2/)).bytes);
  expect(await open(page, Buffer.from(files['one-fleck.png']!))).toMatchObject({ width: 800, height: 720 });
  expect(await open(page, Buffer.from(files['two-fleck.png']!))).toMatchObject({ width: 500, height: 500 });
});

test('fills clear parts of a PNG when it becomes a JPG', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'logo.png', 'image/png', 400, 300, true));
  await expect(word(page, 'Format')).toHaveText('PNG');
  await pick(page, 'JPG');
  await page.getByLabel('Colour behind the clear parts').fill('#ff0000');
  await page.keyboard.press('Escape');
  await convert(page);
  const { pixel } = await open(page, (await download(page, /^Download, /)).bytes, 390, 150);
  expect(pixel[0]).toBeGreaterThan(240);
  expect(pixel[1]).toBeLessThan(12);
});

test('leaves location data out', async ({ page }) => {
  const plain = await picture(page, 'phone.jpg', 'image/jpeg', 300, 200);
  const exif = Buffer.concat([Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\0\0\0\0\0', 'latin1'), Buffer.from('GPS 12.345 67.890')]);
  const head = Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255]);
  const buffer = Buffer.concat([plain.buffer.subarray(0, 2), head, exif, plain.buffer.subarray(2)]);
  await page.setInputFiles(input, { ...plain, buffer });
  await convert(page);
  const { bytes } = await download(page, /^Download, /);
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
  await expect(word(page, 'Size')).toHaveText('their own size');
  await pick(page, 'WebP');
  await word(page, 'Size').click();
  await page.getByRole('button', { name: '50%', exact: true }).click();
  await expect(word(page, 'Size')).toHaveText('50% of their size');
  await page.keyboard.press('Escape');
  await convert(page);
  const { name, bytes } = await download(page, /Download all 3/);
  expect(name).toBe('images-fleck.zip');
  const files = unzipSync(bytes);
  expect(Object.keys(files).sort()).toEqual(['one-fleck.webp', 'three-fleck.webp', 'two-fleck.webp']);
  expect(await open(page, Buffer.from(files['two-fleck.webp']!))).toMatchObject({ width: 300, height: 450 });
});

test('opening more images does not disturb the one being made', async ({ page }) => {
  // A tight limit keeps the first picture busy while larger ones are still being opened
  await pick(page, 'PNG');
  await word(page, 'File size').click();
  await page.getByLabel('Largest file size in KB').fill('20');
  await page.keyboard.press('Escape');
  const files = [await picture(page, 'first.png', 'image/png', 900, 700)];
  for (const [i, width] of [1500, 2100, 2700, 3300, 3900].entries()) files.push(await picture(page, `later-${i}.png`, 'image/png', width, 2400));
  await page.setInputFiles(input, files);
  await expect(result(page)).toContainText('first.png was');
});

test('the button makes it, and a change takes that back', async ({ page }) => {
  await page.setInputFiles(input, await picture(page, 'a.png', 'image/png', 400, 300));
  await said(page, '400 × 300');
  await expect(page.getByRole('button', { name: /^Download/ })).toHaveCount(0);
  await convert(page);
  await pick(page, 'JPG');
  await expect(page.getByRole('button', { name: 'Convert', exact: true })).toBeVisible();
  // The example can be tried in the same way
  await page.getByRole('button', { name: 'Start over' }).click();
  await page.getByRole('button', { name: 'Convert the train picture' }).click();
  await expect(page.getByRole('button', { name: /^Download, / })).toBeEnabled();
});

test('says what is wrong with a broken file, and starts over', async ({ page }) => {
  await page.setInputFiles(input, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await expect(page.getByText('This file could not be opened. Try a JPG, PNG or WebP.')).toBeVisible();
  await expect(result(page)).toHaveText('broken.png');
  // A good file takes the place of the broken one
  await page.setInputFiles(input, await picture(page, 'good.png', 'image/png', 300, 200));
  await said(page, '300 × 200');
  await expect(page.getByRole('list', { name: 'Images' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(page.getByRole('button', { name: 'Choose images' })).toBeVisible();
  await said(page, '1344 × 756');
});

test('takes one image out of a set', async ({ page }) => {
  await page.setInputFiles(input, [await picture(page, 'one.jpg', 'image/jpeg', 500, 400), await picture(page, 'two.jpg', 'image/jpeg', 300, 200)]);
  await page.getByRole('button', { name: 'Show two.jpg' }).click();
  await expect(result(page)).toContainText('two.jpg');
  await page.getByRole('button', { name: 'Remove two.jpg' }).click();
  await said(page, '500 × 400');
});

test('nothing in the bar is cut off', async ({ page }) => {
  for (const name of ['Size', 'Format', 'File size'] as const) {
    await word(page, name).click();
    const card = (await page.getByRole('dialog', { name }).boundingBox())!;
    const width = await page.evaluate(() => innerWidth);
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(width);
    expect(card.y).toBeGreaterThanOrEqual(0);
    await page.keyboard.press('Escape');
  }
});

test('the first screen fills the window exactly', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones scroll');
  for (const [width, height] of [[1920, 961], [1536, 730], [1366, 625], [2560, 1300]] as const) {
    await page.setViewportSize({ width, height });
    const sizes = await page.evaluate(() => [document.querySelector('main section')!.getBoundingClientRect().height, document.documentElement.scrollWidth - innerWidth]);
    expect(sizes, `${width}x${height}`).toEqual([height, expect.any(Number)]);
    expect(sizes[1]).toBeLessThanOrEqual(0);
  }
});
