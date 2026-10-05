import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, '.') },
  },
  test: {
    environment: 'node',
    // .test.tsx covers the handful of React-component-level tests (e.g. the
    // auth/confirm page's click-not-render verifyOtp behaviour) that need to
    // render real markup; they opt into jsdom per-file with a
    // `// @vitest-environment jsdom` pragma rather than changing the
    // suite-wide default, so every plain-logic .test.ts file keeps running
    // in the fast, DOM-free `node` environment.
    include: ['__tests__/**/*.test.ts', '__tests__/**/*.test.tsx'],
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
