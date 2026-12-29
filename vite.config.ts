/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { offline } from './vite/offline.ts';

// base './' keeps all asset URLs relative, so the build works under
// https://<user>.github.io/<repo>/ without knowing the repo name.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), offline()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    // Servers for a test start in one of these, on slow machines too.
    hookTimeout: 40_000,
  },
});
