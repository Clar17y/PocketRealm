import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@pocketrealm/shared/constants': resolve(__dirname, '../shared/src/constants'),
      '@pocketrealm/shared': resolve(__dirname, '../shared/src/index.ts'),
      '@pocketrealm/game-engine': resolve(__dirname, '../game-engine/src/index.ts'),
    },
  },
  test: {
    include: ['prisma/seed-data/**/*.test.ts', 'src/**/*.test.ts'],
    exclude: ['dist/**', 'node_modules/**'],
    pool: 'forks',
    // The tests of the direct client share a database, and some of them count all rows of a table.
    fileParallelism: false,
  },
});
