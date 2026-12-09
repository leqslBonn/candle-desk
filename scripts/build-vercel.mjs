import { build } from 'vite';

await build({
  configFile: false,
  publicDir: false,
  build: {
    target: 'node24',
    emptyOutDir: false,
    outDir: 'server',
    lib: { entry: 'server/vercel.ts', formats: ['es'], fileName: () => 'vercel-handler.mjs' },
    rollupOptions: { external: [/^node:/, /^@auth\/core(?:\/|$)/, /^postgres$/] },
  },
});
