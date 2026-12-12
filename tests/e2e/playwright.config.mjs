import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: ['happy-paths.spec.mjs'],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000
  },
  reporter: [
    ['list'],
    ['json', { outputFile: 'results.json' }]
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://100.127.7.44:5150',
    headless: true,
    viewport: { width: 1366, height: 820 },
    actionTimeout: 10_000,
    screenshot: 'only-on-failure'
  }
});
