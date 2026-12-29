import { expect, test } from '@playwright/test';
import { assetFolder } from '../../scripts/asset-folder.mjs';

const PAGES = ['/', '/logo-remover', '/images', '/background-remover', '/ai-upscaler', '/about', '/privacy', '/data', '/terms', '/licences'];

for (const path of PAGES) {
  test(`${path} opens without errors and fits the screen`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(path);
    await expect(page.locator('h1')).toHaveCount(1);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('every page has its own title and preview', async ({ page, request }) => {
  const titles = new Set<string>();
  for (const path of PAGES) {
    await page.goto(path);
    const meta = (name: string) => page.locator(`meta[property="${name}"], meta[name="${name}"]`).getAttribute('content');
    const title = await page.title();
    titles.add(title);
    expect(title).toContain('Fleck');
    expect(await meta('og:title')).toBe(title);
    expect(await meta('og:description')).toBe(await meta('description'));
    expect(await meta('twitter:card')).toBe('summary_large_image');
    expect(new URL((await meta('og:url'))!).pathname).toBe(path);
    const image = await request.get(new URL((await meta('og:image'))!).pathname);
    expect(image.headers()['content-type']).toBe('image/jpeg');
  }
  expect(titles.size).toBe(PAGES.length);
});

test('unknown addresses get the not-found page', async ({ page }) => {
  const response = await page.goto('/nope');
  expect(response?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Nothing here');
});

test('the header gathers into a pill on scroll', async ({ page }) => {
  await page.goto('/');
  const header = page.locator('header').first();
  await expect(header).toHaveAttribute('data-gathered', 'false');
  await page.evaluate(() => scrollTo(0, 500));
  await expect(header).toHaveAttribute('data-gathered', 'true');
});

test('starts in light and remembers dark', async ({ page }) => {
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const toggle = page.getByRole('button', { name: 'Switch between light and dark' });
  await page.emulateMedia({ colorScheme: 'dark' }); // the device's own setting must not decide
  await page.goto('/');
  expect(await ground()).toBe('rgb(243, 246, 247)');
  await toggle.click();
  await page.reload();
  expect(await ground()).toBe('rgb(20, 26, 31)');
  await page.goto('/privacy');
  expect(await ground()).toBe('rgb(20, 26, 31)');
  await toggle.click();
  await page.reload();
  expect(await ground()).toBe('rgb(243, 246, 247)');
});

test('taking the white away works from the keyboard', async ({ page }) => {
  await page.goto('/logo-remover');
  const dial = page.getByLabel(/White taken away/);
  await dial.focus();
  await dial.press('End');
  await expect(page.getByText('Too much. Now it’s darker than the table.')).toBeVisible();
});

test('the price always goes back to zero', async ({ page }) => {
  await page.goto('/');
  const price = page.getByLabel('Name your price in dollars');
  await price.focus();
  await price.press('End');
  await expect(page.getByText('Nice try. Still $0.')).toBeVisible();
  await expect(price).toHaveValue('0');
});

for (const path of ['/', '/logo-remover']) {
  test(`the first screen of ${path} fits the window exactly`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones have their own proportions');
    for (const [width, height] of [[1920, 961], [1536, 730], [1366, 625], [2560, 1300]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      const size = await page.evaluate(() => ({ hero: Math.round(document.querySelector('main section')!.getBoundingClientRect().height), sideways: document.documentElement.scrollWidth - innerWidth }));
      expect(size.hero, `${width}x${height}`).toBe(height);
      expect(size.sideways).toBeLessThanOrEqual(0);
    }
  });
}


test('the logo leads to the top of the start page', async ({ page }) => {
  const logo = page.locator('header').first().getByRole('link', { name: /^Fleck/ });
  const atTop = () => page.waitForFunction(() => scrollY === 0 && location.pathname === '/' && !location.hash);

  await page.goto('/');
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await logo.click();
  await atTop();

  await page.goto('/#price');
  await page.waitForFunction(() => scrollY > 500);
  await logo.click();
  await atTop();

  await page.goto('/privacy');
  await page.evaluate(() => scrollTo({ top: 400, behavior: 'instant' }));
  await logo.click();
  await atTop();
  await expect(page.locator('h1')).toHaveText('Edit pictures and videos without uploading them');
});

test('no script comes from an address that an older version of the site used', async ({ page }) => {
  // A browser that kept a worker from before the headers changed refuses to start it, and then no tool works
  const scripts: string[] = [];
  page.on('response', (r) => /\/_next\/static\/.*\.js/.test(r.url()) && scripts.push(r.url()));
  await page.goto('/logo-remover');
  await page.locator('input[type=file]').first().setInputFiles('public/lighthouse.webp');
  await page.getByRole('button', { name: 'Clean it' }).click();
  await expect(page.locator('li[data-status]')).toHaveAttribute('data-status', 'done');
  const workers = scripts.filter((u) => u.includes('worker'));
  expect(workers.length).toBeGreaterThan(0);
  for (const u of workers) expect(u).toContain(`/${assetFolder()}/_next/static/`);
});

for (const path of ['/', '/logo-remover', '/images', '/background-remover', '/ai-upscaler']) {
  test(`${path} shows a soft example picture before anything else has loaded`, async ({ page }) => {
    // Pictures and scripts are held back, as on a very slow connection
    let open = () => {};
    const gate = new Promise<void>((r) => (open = r));
    await page.route(/\.(webp|jpg)$|\.js(\?|$)/, async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto(path, { waitUntil: 'commit' });
    const preview = page.locator('main img[data-preview]').first();
    const picture = page.locator('main img[data-soft]').first();
    await expect.poll(() => preview.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0 && i.clientWidth > 200)).toBe(true);
    await expect(picture).toHaveCSS('opacity', '0');
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    open();
    // The image tool swaps the example for the working one, so there it is enough that a picture is on the mat
    if (path === '/images') await expect(page.getByRole('img', { name: /lighthouse\.webp at/ })).toBeVisible();
    else await expect(page.locator('main img[data-soft][data-seen]').first()).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}
