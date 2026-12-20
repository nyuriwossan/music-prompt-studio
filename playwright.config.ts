import { defineConfig } from '@playwright/test';

// この環境では Playwright 同梱の WebKit/Chromium を取得できないため、インストール済みの Google Chrome を使う。
// WebKit（Safari）の自動テストは未実施（Phase 3 で実機確認）。
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  reporter: [['list'], ['json', { outputFile: 'reports/e2e-results.json' }]],
  // E2E_BASE_URL を指定すると、そのURL（例：GitHub Pages と同じサブディレクトリ配信）に対して実行する
  webServer: process.env.E2E_BASE_URL ? undefined : { command: 'npx vite preview --port 4173 --strictPort', port: 4173, reuseExistingServer: true },
  use: { baseURL: process.env.E2E_BASE_URL || 'http://localhost:4173/', channel: 'chrome', launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } },
  projects: [
    { name: 'mobile-chrome', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: 'desktop-chrome', use: { viewport: { width: 1280, height: 860 } } },
  ],
});
