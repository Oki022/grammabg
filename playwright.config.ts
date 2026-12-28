/// <reference types="node" />
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  // Azure reads the results from the XML file and shows them in its Tests tab.
  reporter: process.env.CI ? [['list'], ['junit', { outputFile: 'test-results/results.xml' }], ['html', { open: 'never' }]] : 'html',
  use: {
    // The live site, unless another address is given: BASE_URL=http://localhost:4173
    baseURL: process.env.BASE_URL ?? 'https://grammabg.com',
    locale: 'bg-BG',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
