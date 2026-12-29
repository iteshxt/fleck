import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const APPLE = 'public/apple.webp';
const GREEN = 'tests/browser/green.mp4';
const pick = (page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) => page.locator('input[type=file]').first().setInputFiles(file);
/** Nothing happens before this is pressed. */
const begin = (page: Page) => page.getByRole('button', { name: /^Remove the (background|screen)$/ }).click();
const ready = (page: Page) => expect(page.getByRole('button', { name: /^What goes behind/ })).toBeVisible({ timeout: 45_000 });
const download = async (page: Page) => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
};
/** Colours of a saved picture at a few places, given in parts of its size. */
const look = (page: Page, bytes: Buffer, spots: [number, number][]) =>
  page.evaluate(async ([list, spots]) => {
    const b = await createImageBitmap(new Blob([new Uint8Array(list)]));
    const ctx = new OffscreenCanvas(b.width, b.height).getContext('2d')!;
    ctx.drawImage(b, 0, 0);
    return { width: b.width, height: b.height, at: spots.map(([x, y]) => [...ctx.getImageData(Math.round(x * b.width), Math.round(y * b.height), 1, 1).data]) };
  }, [[...bytes], spots] as const);
/** The same for one frame of a saved video. */
const lookFilm = (page: Page, bytes: Buffer, type: string, spots: [number, number][]) =>
  page.evaluate(async ([list, type, spots]) => {
    const v = Object.assign(document.createElement('video'), { muted: true, src: URL.createObjectURL(new Blob([new Uint8Array(list)], { type })) });
    await new Promise((r, no) => ((v.onloadeddata = r), (v.onerror = no)));
    v.currentTime = 0.5;
    await new Promise((r) => (v.onseeked = r));
    const ctx = new OffscreenCanvas(v.videoWidth, v.videoHeight).getContext('2d')!;
    ctx.drawImage(v, 0, 0);
    return { width: v.videoWidth, height: v.videoHeight, length: v.duration, at: spots.map(([x, y]) => [...ctx.getImageData(Math.round(x * v.videoWidth), Math.round(y * v.videoHeight), 1, 1).data]) };
  }, [[...bytes], type, spots] as const);

test('cuts a picture out and saves it clear, without asking anyone else', async ({ page }) => {
  const errors: string[] = [];
  const asked: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.context().on('request', (r) => asked.push(r.url()));
  await page.goto('/background-remover');
  await pick(page, APPLE);
  await begin(page);
  await ready(page);
  const { name, bytes } = await download(page);
  expect(name).toBe('apple-fleck.png');
  const { width, height, at } = await look(page, bytes, [[0.05, 0.1], [0.95, 0.9], [0.5, 0.7], [0.5, 0.4]]);
  expect([width, height]).toEqual([620, 620]);
  expect(at.map((c) => c[3])).toEqual([0, 0, 255, 255]);
  expect(asked.filter((u) => !/^(http:\/\/127\.0\.0\.1:4310|blob:http:\/\/127\.0\.0\.1:4310|data:)/.test(u))).toEqual([]);
  expect(errors).toEqual([]);
});

test('puts a colour behind, and fixes by hand', async ({ page }) => {
  await page.goto('/background-remover');
  await pick(page, APPLE);
  await begin(page);
  await ready(page);
  await page.getByRole('button', { name: /^What goes behind/ }).click();
  await page.getByRole('button', { name: 'black' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Fix by hand' }).click();
  // The test's own clicks can scroll the page, and the brush needs the picture in sight
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  const box = (await page.locator('canvas[data-mode=brush]').boundingBox())!;
  const stroke = async (x: number, y: number) => {
    await page.mouse.move(box.x + box.width * x - 6, box.y + box.height * y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * x + 6, box.y + box.height * y, { steps: 3 });
    await page.mouse.up();
  };
  // It says what to do, and shows how large the brush is before anyone paints
  await expect(page.getByText('Paint on the picture to bring parts back')).toBeVisible();
  const ring = page.locator('i[data-waiting]');
  await page.getByLabel('Brush size').fill('90');
  await expect(ring).toHaveCSS('width', '90px');
  await page.getByLabel('Brush size').fill('46');
  await stroke(0.06, 0.2);
  await expect(page.getByText(/^Paint on the picture/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Erase' }).click();
  await stroke(0.5, 0.7);
  await stroke(0.3, 0.4);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  const { name, bytes } = await download(page);
  expect(name).toBe('apple-fleck.jpg');
  const { at } = await look(page, bytes, [[0.95, 0.9], [0.06, 0.2], [0.5, 0.7], [0.3, 0.4]]);
  const light = at.map((c) => (c[0]! + c[1]! + c[2]!) / 3);
  expect(light[0]).toBeLessThan(6);
  expect(light[1], 'the window was brought back').toBeGreaterThan(60);
  expect(light[2], 'the apple was erased').toBeLessThan(6);
  expect(light[3], 'the last stroke was undone').toBeGreaterThan(30);
});

test('waits for the button, and moving starts closer', async ({ page }) => {
  await page.goto('/background-remover');
  await pick(page, APPLE);
  await expect(page.getByRole('button', { name: 'Remove the background' })).toBeFocused();
  // The page stays where it is, and nothing has begun
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.waitForTimeout(1200);
  await expect(page.getByRole('button', { name: 'Remove the background' })).toBeVisible();
  await begin(page);
  await ready(page);
  await page.getByRole('button', { name: 'Fix by hand' }).click();
  // At its full size there would be nothing to move
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Zoom' }).getByRole('button', { name: /%/ })).toHaveText('200%');
});

test('zooms in, and paints finely in the right place', async ({ page, isMobile }) => {
  await page.goto('/background-remover');
  await pick(page, APPLE);
  await begin(page);
  await ready(page);
  await page.getByRole('button', { name: 'Fix by hand' }).click();
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  const zoom = page.getByRole('group', { name: 'Zoom' });
  const amount = zoom.getByRole('button', { name: /%/ });
  const box = (await page.locator('canvas[data-mode=brush]').boundingBox())!;
  const at = (x: number, y: number) => [box.x + box.width * x, box.y + box.height * y] as const;
  if (isMobile) for (let i = 0; i < 4; i++) await zoom.getByRole('button', { name: 'Zoom in' }).click();
  else {
    // Around the pointer, and the page stays where it is
    await page.mouse.move(...at(0.5, 0.5));
    for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  }
  await expect(amount).toHaveText(/^(4|5)\d\d%$/);
  await page.getByRole('button', { name: 'Erase' }).click();
  await page.getByLabel('Brush size').fill('40');
  // A dab in the middle of the frame is a small one in the middle of the picture
  await page.mouse.move(...at(0.5, 0.5));
  await page.mouse.down();
  await page.mouse.up();
  // With the hand nothing is painted
  await page.getByRole('group', { name: 'What the pointer does' }).getByRole('button', { name: 'Move' }).click();
  await expect(page.getByText('Drag the picture to move it.')).toBeVisible();
  await page.mouse.move(...at(0.6, 0.6));
  await page.mouse.down();
  await page.mouse.move(...at(0.3, 0.4), { steps: 5 });
  await page.mouse.up();
  await amount.click();
  await expect(amount).toHaveText('100%');
  await page.getByRole('button', { name: 'Done' }).click();
  const { at: found } = await look(page, (await download(page)).bytes, [[0.5, 0.5], [0.56, 0.5], [0.5, 0.44], [0.4, 0.6]]);
  expect(found.map((c) => c[3])).toEqual([0, 255, 255, 255]);
});

test('loads the models on the start page and keeps them for the next visit', async ({ page, context }) => {
  const asked: string[] = [];
  context.on('request', (r) => /\/models\/|\.gz$/.test(r.url()) && asked.push(new URL(r.url()).pathname));
  const kept = () => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).length))).reduce((a, n) => a + n, 0));
  await page.goto('/');
  await expect.poll(kept, { timeout: 20_000 }).toBe(3);
  expect(asked.length).toBe(3);
  await page.goto('/background-remover');
  await pick(page, APPLE);
  await begin(page);
  await ready(page);
  expect(asked.length, 'nothing was loaded twice').toBe(3);
});

test('says so when there is no subject', async ({ page }) => {
  await page.goto('/background-remover');
  const bytes = await page.evaluate(async () => {
    const c = new OffscreenCanvas(400, 300);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#8a8a8a';
    ctx.fillRect(0, 0, 400, 300);
    return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
  });
  await pick(page, { name: 'grey.png', mimeType: 'image/png', buffer: Buffer.from(bytes) });
  await begin(page);
  await expect(page.getByText(/No clear subject found/)).toBeVisible({ timeout: 45_000 });
});

test('takes the screen out of a video, clear or with a colour', async ({ page }) => {
  await page.goto('/background-remover');
  await pick(page, GREEN);
  await begin(page);
  await ready(page);
  await expect(page.getByRole('button', { name: 'What to take away: the screen' })).toBeVisible();
  await page.getByRole('button', { name: 'Make the video' }).click();
  await expect(page.getByRole('button', { name: 'Download' })).toBeVisible({ timeout: 45_000 });
  const clear = await download(page);
  expect(clear.name).toBe('green-fleck.webm');
  const film = await lookFilm(page, clear.bytes, 'video/webm', [[0.1, 0.1], [0.5, 0.5]]);
  expect([film.width, film.height]).toEqual([320, 180]);
  expect(Math.abs(film.length - 1)).toBeLessThan(0.15);
  expect(film.at[0]![3]).toBeLessThan(8);
  expect(film.at[1]![3]).toBeGreaterThan(247);
  expect(film.at[1]![0]).toBeGreaterThan(180);

  await page.getByRole('button', { name: /^What goes behind/ }).click();
  await page.getByRole('button', { name: 'yellow' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Make the video' }).click();
  await expect(page.getByRole('button', { name: 'Download' })).toBeVisible({ timeout: 45_000 });
  const coloured = await download(page);
  expect(coloured.name).toBe('green-fleck.mp4');
  const { at } = await lookFilm(page, coloured.bytes, 'video/mp4', [[0.1, 0.1], [0.5, 0.5]]);
  expect(Math.abs(at[0]![0]! - 0xf4) + Math.abs(at[0]![1]! - 0xc9)).toBeLessThan(24);
  expect(at[1]![0]! - at[1]![1]!).toBeGreaterThan(110);
});

test('asks for the colour when a video has no plain screen', async ({ page }) => {
  await page.goto('/background-remover');
  await pick(page, 'tests/browser/clip.mp4');
  await expect(page.getByText(/No green or blue screen found/).first()).toBeVisible({ timeout: 30_000 });
});
