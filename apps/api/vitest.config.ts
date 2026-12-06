import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // server.ts only wires things together and starts listening; everything it uses is tested.
      exclude: ['src/**/*.test.ts', 'src/server.ts'],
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
