import { defineConfig, devices } from '@playwright/test'

// End-to-end tests drive a real browser against the running app.
//
//   npm run e2e                                     -> builds the app and tests `vite preview` locally
//   BASE_URL=http://localhost:8080 npm run e2e      -> tests an app that's already running (e.g. the Docker image)
//   BASE_URL=https://<beta-url> npm run e2e         -> tests a deployed stage (this is what beta's verify step does)
const externalUrl = process.env.BASE_URL
const localUrl = 'http://localhost:4173'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: externalUrl ?? localUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // Students often join on phones.
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: externalUrl
    ? undefined
    : {
        command: 'npm run build && npm run preview -- --port 4173 --strictPort',
        url: localUrl,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
})
