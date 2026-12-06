import { defineConfig } from 'vitest/config';
import pkg from './package.json';

// Relative base so the build works on GitHub Pages under /<repo>/.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  test: { include: ['src/**/*.test.ts'] },
});
