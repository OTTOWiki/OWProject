import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './test/e2e',
  timeout: 60000,
  expect: { timeout: 10000 },
  // 游戏页面单实例 + 单 worker，避免并发抢端口/共享 localStorage 状态
  fullyParallel: false,
  workers: 1,
  reporter: [
    ['list'],
    // /test/ 页面会读取这份 JSON 展示 e2e 结果
    ['json', { outputFile: 'test-results/e2e.json' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    headless: true,
    launchOptions: { args: ['--mute-audio'] },
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npx --yes serve . -l 3000',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: true,
    timeout: 120000,
  },
});
