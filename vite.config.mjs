import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: { input: { chart: 'index.html', roadmap: 'roadmap.html', install: 'install.html' } },
  },
});
