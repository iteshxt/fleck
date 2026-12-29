import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';

const PICTURE = 'public/lighthouse.webp';
const CLIP = 'tests/browser/clip.mp4';
const pick = (page: Page, files: string | string[] | { name: string; mimeType: string; buffer: Buffer } | { name: string; mimeType: string; buffer: Buffer }[]) => page.locator('input[type=file]').setInputFiles(files);
/** Chooses files and presses the button that starts the work. */
async function clean(page: Page, files: Parameters<typeof pick>[1]) {
  await pick(page, files);
  await page.getByRole('button', { name: /^Clean (it|all)/ }).click();
}
const rows = (page: Page) => page.locator('li[data-status]');

/** Everything the page asks for, workers included. */
function watchRequests(page: Page) {
  const seen: string[] = [];
  page.context().on('request', (r) => seen.push(`${r.method()} ${r.url()}`));
  return seen;
}

test('cleans a picture and saves it in the same format', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/logo-remover');
  await clean(page, PICTURE);
  await expect(rows(page).first()).toHaveAttribute('data-status', 'done');
  await expect(rows(page).first()).toContainText('Logo removed, file data cleared');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  expect(download.suggestedFilename()).toBe('lighthouse-fleck.webp');
  expect(readFileSync(await download.path()).subarray(8, 12).toString()).toBe('WEBP');
  expect(errors).toEqual([]);
});

test('says so when there is no logo', async ({ page }) => {
  await page.goto('/logo-remover');
  await clean(page, 'public/room.jpg');
  await expect(rows(page).first()).toContainText('No logo found', { timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Hold to see the original' })).toHaveCount(0);
});

test('packs several pictures into a zip', async ({ page }) => {
  const buffer = readFileSync(PICTURE);
  await page.goto('/logo-remover');
  await clean(page, ['a', 'b', 'c'].map((n) => ({ name: `${n}.webp`, mimeType: 'image/webp', buffer })));
  await expect(page.getByText('3 of 3 images ready')).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download all' }).click()]);
  expect(Object.keys(unzipSync(readFileSync(await download.path()))).sort()).toEqual(['a-fleck.webp', 'b-fleck.webp', 'c-fleck.webp']);
});

test('takes 20 pictures at most', async ({ page }) => {
  await page.goto('/logo-remover');
  await page.locator('input[type=file]').setInputFiles(Array.from({ length: 23 }, (_, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: Buffer.from('x') })));
  await expect(rows(page)).toHaveCount(20);
  await expect(page.getByText('the first 20 were added')).toBeVisible();
});

test('explains files it cannot open', async ({ page }) => {
  await page.goto('/logo-remover');
  await clean(page, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await expect(rows(page).first()).toContainText('This file could not be opened');
  await pick(page, { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.getByText('Anything else was left out')).toBeVisible();
});

test('cleans a video and shows real progress', async ({ page }) => {
  await page.goto('/logo-remover');
  // The clip is cleaned in well under a second, so write down every status instead of looking now and then
  await page.evaluate(() => {
    const said: string[] = [];
    Object.assign(window, { said });
    new MutationObserver(() => {
      const text = document.querySelector('li[data-status]')?.textContent;
      if (text) said.push(text);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await clean(page, CLIP);
  await expect(rows(page).first()).toHaveAttribute('data-status', 'done', { timeout: 60_000 });
  await expect(rows(page).first()).toContainText('Logo removed');
  const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
  const frames = said.flatMap((t) => /Cleaning frame (\d+) of 60/.exec(t)?.[1] ?? []).map(Number);
  expect(new Set(frames).size).toBeGreaterThan(3);
  expect(frames).toEqual([...frames].sort((a, b) => a - b));
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  expect(download.suggestedFilename()).toBe('clip-fleck.mp4');
  const bytes = readFileSync(await download.path());
  expect(bytes.subarray(4, 8).toString()).toBe('ftyp');
  expect(bytes.includes('made for tests')).toBe(false);
  await page.waitForFunction(() => [...document.querySelectorAll('video')].filter((v) => v.src.startsWith('blob:')).every((v) => v.readyState >= 1 && Math.abs(v.duration - 2.5) < 0.1));
});

test('cancels a running video', async ({ page }) => {
  await page.goto('/logo-remover');
  await clean(page, CLIP);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(rows(page).first()).toContainText('Cancelled');
});

test('tells people when the browser cannot save video', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(globalThis, 'VideoEncoder'));
  await page.goto('/logo-remover');
  await pick(page, CLIP);
  await expect(rows(page).first()).toContainText('Images work here');
  await expect(page.getByRole('button', { name: 'Clean it' })).toHaveCount(0);
});

test('sends nothing about the files anywhere', async ({ page, baseURL }) => {
  const seen = watchRequests(page);
  await page.goto('/logo-remover');
  await clean(page, { name: 'my-secret-picture.webp', mimeType: 'image/webp', buffer: readFileSync(PICTURE) });
  await expect(rows(page).first()).toHaveAttribute('data-status', 'done');
  await clean(page, { name: 'my-secret-video.mp4', mimeType: 'video/mp4', buffer: readFileSync(CLIP) });
  await expect(rows(page).first()).toHaveAttribute('data-status', 'done', { timeout: 60_000 });
  // Only our own files, only read, and never with a file name in the address
  const own = (r: string) => r.startsWith(`GET ${baseURL}/`) || r.startsWith(`HEAD ${baseURL}/`) || /^GET (blob|data):/.test(r);
  expect(seen.filter((r) => !own(r) || r.includes('secret'))).toEqual([]);
  // The policy has to stop it even if some code tried
  const blocked = await page.evaluate(() => fetch('https://example.com/').then(() => false, () => true));
  expect(blocked).toBe(true);
});

test('keeps cleaning pictures without a connection', async ({ page, context }) => {
  await page.goto('/logo-remover');
  await clean(page, PICTURE);
  await expect(rows(page).first()).toHaveAttribute('data-status', 'done');
  await context.setOffline(true);
  await clean(page, { name: 'offline.webp', mimeType: 'image/webp', buffer: readFileSync(PICTURE) });
  await expect(rows(page).first()).toContainText('offline.webp');
  await expect(rows(page).first()).toHaveAttribute('data-status', 'done');
});

test('waits for the button before cleaning', async ({ page }) => {
  await page.goto('/logo-remover');
  await pick(page, ['a', 'b', 'c'].map((n) => ({ name: `${n}.webp`, mimeType: 'image/webp', buffer: readFileSync(PICTURE) })));
  await expect(page.getByText('3 images ready to clean')).toBeVisible();
  await page.waitForTimeout(800);
  for (const row of await rows(page).all()) await expect(row).toHaveAttribute('data-status', 'ready');
  await page.getByRole('button', { name: 'Remove' }).first().click();
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Clean all 2' }).click();
  await expect(page.getByText('2 of 2 images ready')).toBeVisible({ timeout: 30_000 });
});

test('nothing covers the visitor\'s own picture', async ({ page }) => {
  await page.goto('/logo-remover');
  await clean(page, PICTURE);
  await expect(rows(page).first()).toHaveAttribute('data-status', 'done');
  await page.waitForTimeout(900);
  const gap = await page.evaluate(() => {
    const picture = document.querySelector('section img')!.getBoundingClientRect();
    return document.querySelector('li[data-status]')!.getBoundingClientRect().top - picture.bottom;
  });
  expect(gap).toBeGreaterThan(0);
});
