import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, '.') },
  },
  test: {
    environment: 'node',
    include: ['__tests__/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'json'],
      reportsDirectory: 'coverage',
      /**
       * Coverage is measured over the modules this unit suite is responsible
       * for — the governance thresholds, the freshness read-path guard, the
       * identity/auth boundary and request validation. React screens are
       * covered by Playwright, not here; including them would report a number
       * that describes the app rather than the suite.
       */
      include: ['lib/skb/**/*.ts', 'lib/api/authedFetch.ts', 'lib/validation/**/*.ts'],
      thresholds: { lines: 60, functions: 60, statements: 60, branches: 60 },
    },
  },
});
