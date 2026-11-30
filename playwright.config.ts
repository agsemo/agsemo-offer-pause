import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    browserName: 'chromium',
    ...devices['Desktop Chrome'],
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    env: {
      VITE_FIREBASE_PROJECT_ID: 'demo-offerpause-test',
      VITE_FIREBASE_API_KEY: 'test-web-key',
      VITE_FIREBASE_APP_ID: '1:123:web:e2e',
      VITE_RECAPTCHA_ENTERPRISE_SITE_KEY: 'test-site-key',
      VITE_APP_CHECK_LOCAL_DEBUG: 'true',
    },
    timeout: 30_000,
  },
});
