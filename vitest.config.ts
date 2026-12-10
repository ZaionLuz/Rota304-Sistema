import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['packages/**/*.test.ts', 'apps/server/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    env: { DATABASE_URL: 'file:./test.db', JWT_SECRET: 'teste' },
    globalSetup: ['apps/server/test/global-setup.ts'],
    testTimeout: 30000,
  },
});
