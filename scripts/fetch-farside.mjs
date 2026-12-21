// Downloads Farside's bitcoin ETF flow table and rewrites data/farside-btc-etf-flows.csv when it changed.
// Used by .github/workflows/update-etf-costs.yml (Farside answers GitHub runners, not every network).
// Pass a saved page as the first argument to skip the download: the workflow downloads with curl,
// which Farside's Cloudflare accepts from runners while Node's fetch was refused.
// Prints changed=true|false, and appends it to $GITHUB_OUTPUT when that is set.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { checkFarsideUpdate, farsideHtmlToCsv } from '../src/farside-html.ts';

const source = 'https://farside.co.uk/bitcoin-etf-flow-all-data/';
const target = new URL('../data/farside-btc-etf-flows.csv', import.meta.url);
async function download() {
  const response = await fetch(source, {
  headers: {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    Accept: 'text/html',
  },
  signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Farside answered ${response.status}`);
  return response.text();
}
const next = farsideHtmlToCsv(process.argv[2] ? readFileSync(process.argv[2], 'utf8') : await download());
const previous = readFileSync(target, 'utf8');
// The first stored copy ended with a "#total" line; compare data only.
const data = (csv) => csv.split('\n').filter((line) => line && !line.startsWith('#')).join('\n');
const changed = data(previous) !== data(next);
if (changed) {
  const { added, rewritten } = checkFarsideUpdate(previous, next);
  writeFileSync(target, next);
  console.log(`Farside: ${added} new days, ${rewritten} older rows corrected, last ${next.trim().split('\n').at(-1).slice(0, 10)}`);
} else console.log('Farside: no change');
console.log(`changed=${changed}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
