import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': fromRoot('./src'),
      // `server-only` lanza un error fuera de React Server Components; en pruebas no aplica.
      'server-only': fromRoot('./src/test/server-only-stub.ts'),
    },
  },
  test: {
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.devnet.test.ts'],
        },
      },
      {
        // Pagos reales en Solana Devnet: lentos y dependen de la red. Solo con `npm run test:devnet`.
        extends: true,
        test: {
          name: 'devnet',
          include: ['src/**/*.devnet.test.ts'],
          testTimeout: 120_000,
          hookTimeout: 240_000,
        },
      },
    ],
  },
});
