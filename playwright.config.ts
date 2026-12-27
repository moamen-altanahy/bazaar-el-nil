import { defineConfig, devices } from '@playwright/test';

// The browser suite runs against the real app and a real database: the CI job starts Postgres,
// seeds it, then lets Playwright drive the pages a visitor actually uses.
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['json', { outputFile: 'playwright-report.json' }]] : 'list',
  use: {
    baseURL: process.env.BASE_URL || 'http://127.0.0.1:3118',
    trace: 'retain-on-failure',
  },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        // Its own server on its own port: the browser suite must not share the rate limiter with
        // the API suite that ran before it, or a legitimate save is refused with a 429.
        command: 'node scripts/dev-server.js',
        url: 'http://127.0.0.1:3118/api/health',
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        // env replaces the inherited environment for the command, so the database the suite runs against
        // is passed explicitly instead of being taken from the shell by accident.
        env: {
          ...process.env as Record<string, string>,
          PORT: '3118',
          DATABASE_URL: process.env.DATABASE_URL || '',
          APP_VERSION: process.env.APP_VERSION || '1.2.0',
          ADMIN_KEY: process.env.ADMIN_KEY || 'ci-admin-key-7f3c1d',
          THROTTLE_LIMIT: '100000',
          READ_LIMIT: '100000',
          WRITE_LIMIT: '100000',
          AUDIT_KEY: process.env.AUDIT_KEY || 'ci-audit-key',
        },
      },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
