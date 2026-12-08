// Local stand-in for the Site: serves the built Worker (`npm run build` first) with an in-memory
// SQLite copy of D1 and a fixed signed-in identity, so /api routes work in a browser.
// Usage: node scripts/serve-worker.mjs [port] [--block-egress]   then open http://127.0.0.1:8787
// --block-egress makes every Worker fetch fail, as when the Site cannot reach Binance or CoinGecko.
import { createServer } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dist/server/index.js';

const port = Number(process.argv.slice(2).find((value) => /^\d+$/.test(value)) ?? 8787);
if (process.argv.includes('--block-egress')) {
  globalThis.fetch = async (input) => { throw new Error(`Blocked Worker request to ${new URL(String(input)).host}`); };
}
const sql = new DatabaseSync(':memory:');
const migrations = new URL('../drizzle/', import.meta.url);
for (const file of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()) {
  sql.exec(await readFile(new URL(file, migrations), 'utf8'));
}
const DB = {
  prepare(query) {
    const statement = (values) => ({
      all: async () => ({ results: sql.prepare(query).all(...values) }),
      run: () => sql.prepare(query).run(...values),
    });
    return { ...statement([]), bind: (...values) => statement(values) };
  },
  async batch(statements) {
    sql.exec('BEGIN');
    try { statements.forEach((statement) => statement.run()); sql.exec('COMMIT'); }
    catch (error) { sql.exec('ROLLBACK'); throw error; }
  },
};

createServer(async (incoming, outgoing) => {
  const chunks = [];
  for await (const chunk of incoming) chunks.push(chunk);
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) if (typeof value === 'string') headers.set(name, value);
  headers.set('oai-authenticated-user-id', 'local-owner');
  const url = `http://${incoming.headers.host ?? `127.0.0.1:${port}`}${incoming.url}`;
  const response = await worker.fetch(new Request(url, {
    method: incoming.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined,
  }), { DB });
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, '127.0.0.1', () => console.log(`Candle Desk worker on http://127.0.0.1:${port}`));
