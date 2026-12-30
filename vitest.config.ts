import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // UI/ストアのテストはファイル先頭の `// @vitest-environment jsdom` で切り替える
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
