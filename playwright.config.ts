import { defineConfig } from '@playwright/test';

// Uses the Chrome that is already installed. Build first: npm run build
export default defineConfig({
  testDir: 'tests/browser',
  timeout: 90_000,
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4310', channel: 'chrome' },
  projects: [
    { name: 'computer', use: { viewport: { width: 1360, height: 850 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
  ],
  webServer: { command: 'node tests/browser/server.mjs', port: 4310, reuseExistingServer: false },
});
