import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',

  use: {
    baseURL: 'http://localhost:8085',
    headless: true,
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },

  // Boot the static site so Playwright can drive the same bundle Netlify serves.
  webServer: {
    command: 'npx serve -l 8085 .',
    port: 8085,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          // Three.js needs GL. SwiftShader works on Linux CI runners without GPU.
          args: ['--use-gl=swiftshader'],
        },
      },
    },
  ],
});
