import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e', testMatch: /.*\.e2e\.ts/, timeout: 60_000,
  use: { baseURL: 'http://127.0.0.1:4399', launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {} },
  webServer: { command: 'npx vite preview --port 4399 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:4399/play.html', reuseExistingServer: true },
});
