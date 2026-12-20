import { defineConfig } from 'vite';

/** The self-hosted service as one file that needs nothing but Node (PLAN.md v2.0 item 2). */
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'service/main.ts',
    outDir: 'dist-service',
    target: 'node20',
    rollupOptions: { output: { entryFileNames: 'strataprox.mjs' } },
  },
});
