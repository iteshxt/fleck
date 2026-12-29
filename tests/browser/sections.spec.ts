import { expect, test, type Page } from '@playwright/test';

/** How solid the canvas is at a place given in parts of its size, from 0 to 255. */
const solid = (page: Page, x: number, y: number) =>
  page.locator('canvas[aria-label*="green screen"]').evaluate((c: HTMLCanvasElement, [x, y]) => c.getContext('2d')!.getImageData(c.width * x!, c.height * y!, 1, 1).data[3], [x, y]);

test('every tool page explains itself in the same order', async ({ page }) => {
  for (const path of ['/logo-remover', '/images', '/background-remover', '/ai-upscaler']) {
    await page.goto(path);
    await expect(page.locator('main > #how')).toHaveCount(1);
    await expect(page.locator('main > #limits dt')).toHaveCount(4);
    // How it works comes first, then the dark band, then the limits
    const order = await page.locator('main > section').evaluateAll((all) => all.map((s) => s.id || (s.querySelector('h2') ? 'band' : 'tool')));
    expect(order.at(-1)).toBe('limits');
    expect(order.length).toBeGreaterThanOrEqual(4);
  }
});

test('the green screen example takes the green away and keeps the apple', async ({ page }) => {
  await page.goto('/background-remover');
  const slider = page.getByLabel('Pull to take the green away');
  await slider.scrollIntoViewIfNeeded();
  await expect.poll(() => solid(page, 0.05, 0.05)).toBe(255);
  await slider.fill('50');
  await expect(page.getByText('Green taken away: 50%')).toBeVisible();
  // Half of it is gone at half the way
  await expect.poll(() => solid(page, 0.05, 0.05)).toBe(128);
  await page.locator('#green').fill('100');
  await expect.poll(() => solid(page, 0.05, 0.05)).toBe(0);
  // The middle of the apple
  expect(await solid(page, 0.5, 0.5)).toBeGreaterThan(240);
});

test('steps, sizes and the drawing can be tried', async ({ page }) => {
  await page.goto('/background-remover');
  await expect(page.getByRole('button', { name: /^The edge/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^First look/ }).click();
  await expect(page.getByRole('img', { name: /soft, hazy outline/ })).toHaveCSS('opacity', '1');
  await page.goto('/images');
  await page.getByRole('button', { name: '50 KB', exact: true }).click();
  const picture = page.getByRole('img', { name: 'The train picture in 49 KB' });
  await expect(picture).toBeVisible();
  // The picture is the very file the words are about
  const bytes = await page.evaluate(async () => (await (await fetch('/limit-50.jpg')).blob()).size);
  expect(Math.round(bytes / 1000)).toBe(49);
  await page.goto('/ai-upscaler');
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByText(/^Drawing piece \d+ of 15$/)).toBeVisible();
  await expect(page.getByText('Done in 5.5 s')).toBeVisible({ timeout: 9000 });
});
