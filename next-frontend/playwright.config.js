import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  // Cold Next development compilation plus multi-page flows can exceed 30s in CI.
  timeout: 60000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  // On CI also stream one line per test so failures are named in the job log
  // (the HTML report is only available as an artifact).
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'html',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 12'] },
    },
  ],

  webServer: process.env.PLAYWRIGHT_SKIP_WEB_SERVER === '1' ? undefined : [
    {
      command: 'cd ../server && node --require ./tests/e2eBootstrap.js server.js',
      env: {
        NODE_ENV: 'test',
        TRAILIE_TEST_PROVIDER_MODE: 'deny_live',
        // Every browser in the suite reaches the API from one loopback address
        // (through the Next dev proxy), so the per-IP production limits
        // (60 anonymous / 50 auth requests per 15 min) are exhausted within a
        // few tests and later pages get 429s. Rate limiting is not under test
        // here; give the single e2e client a budget the suite cannot reach.
        RATE_LIMIT_ANON_MAX: '100000',
        RATE_LIMIT_AUTH_USER_MAX: '100000',
        RATE_LIMIT_AUTH_MAX: '100000',
      },
      port: 5001,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run dev -- --port 3000',
      env: { NODE_ENV: 'development' },
      port: 3000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
