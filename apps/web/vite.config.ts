import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/  ·  https://vitest.dev/config/
export default defineConfig({
  plugins: [react()],
  // Served from the domain root on Cloud Run. Set VITE_BASE to host under a sub-path.
  base: process.env.VITE_BASE ?? '/',
  // In development, forward /api to the API dev server (npm run dev:api), the same way
  // nginx does in production, so the browser only ever talks to one origin.
  server: {
    proxy: { '/api': process.env.API_ORIGIN ?? 'http://localhost:8081' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx,js,jsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx'],
      reporter: ['text', 'html'],
      thresholds: {
        // Floor for the whole app. Raise it as tests are added; never lower it.
        lines: 45,
        functions: 50,
        branches: 35,
        statements: 45,
        // Pure logic in src/lib must be fully tested.
        'src/lib/**': { 100: true },
      },
    },
  },
})
