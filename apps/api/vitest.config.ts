import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // server.ts only wires things together and starts listening; everything it uses is tested.
      // schema.ts is declarations: its foreign-key callbacks only run inside drizzle-kit. The
      // constraints themselves are tested against real Postgres in src/db/db.test.ts.
      // src/test/ holds helpers used by tests, not app code.
      // src/scripts/ are thin command-line wrappers; the logic they call is tested.
      exclude: ['src/**/*.test.ts', 'src/test/**', 'src/scripts/**', 'src/server.ts', 'src/db/schema.ts'],
      reporter: ['text', 'html'],
      thresholds: {
        // New service, so a high floor from day one. Raise it, never lower it.
        lines: 95,
        functions: 95,
        branches: 90,
        statements: 95,
      },
    },
  },
})
