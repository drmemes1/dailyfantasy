// Database tests: every migration on a throwaway local Postgres, then Row Level Security and the trusted functions.
// Run with: npm run test:db  (needs the Postgres server binaries; see docs/DATABASE.md)
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/db/**/*.test.ts'],
    globalSetup: ['tests/db/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
