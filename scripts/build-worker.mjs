import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'vite';

const staticFiles = Object.create(null);
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/vnd.microsoft.icon',
};

async function collect(directory) {
  for (const entry of await readdir(path.join('dist', directory), { withFileTypes: true })) {
    const relative = directory + entry.name;
    if (entry.isDirectory()) {
      await collect(relative + '/');
    } else {
      const mime = contentTypes[path.extname(entry.name)];
      if (!mime) throw new Error(`Unsupported Worker asset: ${relative}`);
      const binary = mime.startsWith('image/');
      const body = (await readFile(path.join('dist', relative))).toString(binary ? 'base64' : 'utf8');
      staticFiles[relative === 'index.html' ? '/' : `/${relative}`] = { body, mime, binary };
    }
  }
}
await collect('');

const assetModule = '\0virtual:candle-assets';
await build({
  configFile: false,
  publicDir: false,
  plugins: [{
    name: 'embed-candle-assets',
    resolveId: (id) => id === 'virtual:candle-assets' ? assetModule : null,
    load: (id) => id === assetModule ? `export default ${JSON.stringify(staticFiles)}` : null,
  }],
  build: {
    target: 'es2022',
    emptyOutDir: false,
    outDir: 'dist/server',
    lib: { entry: 'worker/index.ts', formats: ['es'], fileName: () => 'index.js' },
  },
});
