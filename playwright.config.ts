import { defineConfig } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:8787';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: 2,
  timeout: 60_000,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: ORIGIN,
    locale: 'zh-CN',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    trace: 'retain-on-failure',
    launchOptions: {
      // 装不了 Playwright 自带浏览器的地方，可以指定一个现成的 Chromium。
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: ['--no-proxy-server'],
    },
  },
  webServer: {
    command: 'npm run build && npx wrangler dev --port 8787 --ip 127.0.0.1',
    url: `${ORIGIN}/api/health`,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: { WRANGLER_SEND_METRICS: 'false' },
  },
});
