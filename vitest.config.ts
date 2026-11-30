import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __BLITFRAME_EXTENSION_ID__: JSON.stringify('com.blitframe.ae.test'),
    __BLITFRAME_RELEASE__: 'false',
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20_000,
  },
});
