import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const PICTURE = 'public/lighthouse.webp';
const pick = (page: Page, files: Parameters<ReturnType<Page['locator']>['setInputFiles']>[0]) => page.locator('input[type=file]').setInputFiles(files);
const choices = (page: Page) => page.getByRole('group', { name: /What should I do/ }).getByRole('button');

/** Lets a file go over an element, the way a mouse would. */
async function drop(page: Page, selector: string, path: string, type: string) {
  const data = await page.evaluateHandle(([bytes, name, type]) => {
    const t = new DataTransfer();
    t.items.add(new File([new Uint8Array(bytes)], name, { type }));
    return t;
  }, [[...readFileSync(path)], path.split('/').pop()!, type] as const);
  await page.dispatchEvent(selector, 'dragover', { dataTransfer: data });
  await page.dispatchEvent(selector, 'drop', { dataTransfer: data });
}

test('takes a picture to the logo remover, cleans it, and on to the image tool', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  const loads: string[] = [];
  page.on('request', (r) => r.isNavigationRequest() && loads.push(r.url()));
  await pick(page, PICTURE);
  await expect(choices(page)).toHaveText(['Take the logo off', 'Resize and convert', 'Remove the background']);
  await page.getByRole('button', { name: 'Take the logo off' }).click();
  await expect(page).toHaveURL(/\/logo-remover$/);
  await expect(page.locator('li[data-status]')).toContainText('lighthouse.webp');
  await page.getByRole('button', { name: 'Clean it' }).click();
  await expect(page.locator('li[data-status]')).toHaveAttribute('data-status', 'done');
  await page.getByRole('button', { name: 'Resize or convert it' }).click();
  await expect(page).toHaveURL(/\/images$/);
  await expect(page.getByRole('img', { name: /lighthouse-fleck\.webp at 1344 by 756/ })).toBeVisible();
  // The file never left the page: nothing was loaded anew
  expect(loads).toEqual([]);
  expect(errors).toEqual([]);
});

test('takes several pictures to the image tool', async ({ page }) => {
  await page.goto('/');
  await pick(page, [PICTURE, 'public/room.jpg']);
  await expect(page.getByText('What should I do with these 2?')).toBeVisible();
  await page.getByRole('button', { name: 'Resize and convert' }).click();
  await expect(page.getByRole('list', { name: 'Images' }).getByRole('listitem')).toHaveCount(2);
  // Another visit brings new files, not more of them
  await page.getByRole('link', { name: /^Fleck/ }).first().click();
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeVisible();
  await pick(page, 'public/room.jpg');
  await page.getByRole('button', { name: 'Resize and convert' }).click();
  await expect(page.getByRole('img', { name: /room\.jpg at/ })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Images' })).toHaveCount(0);
});

test('offers only what works for the file', async ({ page }) => {
  await page.goto('/');
  await pick(page, 'tests/browser/clip.mp4');
  await expect(choices(page)).toHaveText(['Take the logo off', 'Remove the background']);
  await page.goto('/');
  await pick(page, { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.getByText('Fleck works with pictures and videos.')).toBeVisible();
});

test('a file let go on a panel goes straight into that tool', async ({ page }) => {
  await page.goto('/');
  await drop(page, 'a[href="/images"][data-ready]', PICTURE, 'image/webp');
  await expect(page).toHaveURL(/\/images$/);
  await expect(page.getByRole('img', { name: /lighthouse\.webp at/ })).toBeVisible();
  await page.goto('/');
  // Not ready yet, so the page asks instead
  await drop(page, 'a[href="/ai-upscaler"][data-ready]', PICTURE, 'image/webp');
  await expect(choices(page)).toHaveCount(3);
  await expect(page).toHaveURL(/\/$/);
});

test('old links to sections find them on the new page', async ({ page }) => {
  await page.goto('/#limits');
  await expect(page).toHaveURL(/\/logo-remover#limits$/);
  await page.waitForFunction(() => Math.abs(document.querySelector('#limits')!.getBoundingClientRect().top) < innerHeight / 2);
});

test('the menu leads from tool to tool', async ({ page, isMobile }) => {
  await page.goto('/logo-remover');
  const menu = page.getByRole('navigation', { name: 'Main' });
  // Phones have one link to all of them
  if (isMobile) {
    await menu.getByRole('link', { name: 'All tools' }).click();
    await expect(page).toHaveURL(/#tools$/);
    return;
  }
  await expect(menu.getByRole('link', { name: 'Logo remover' })).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('link', { name: 'Image tool' }).click();
  await expect(page).toHaveURL(/\/images$/);
  await menu.getByRole('link', { name: 'Logo remover' }).click();
  await expect(page.locator('h1')).toHaveText('Take the Gemini logo off your pictures');
});
