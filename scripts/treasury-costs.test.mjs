import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildEtfCosts, parseEtfCostFile, parseFarsideCsv } from '../src/etf-costs.ts';
import { parseStrategyLedger, validStrategyRows } from '../src/strategy-costs.ts';

const csv = (rows) => ['Date,IBIT,FBTC,GBTC,BTC,Total', ...rows].join('\n');

test('inflows buy at the close and outflows keep the average', () => {
  const table = parseFarsideCsv(csv([
    '2024-01-11,100,,,,100',
    '2024-01-12,-50,,,,-50',
    '2024-01-15,,,,,0.0',
    '2024-01-16,200,,,,200',
  ]));
  assert.equal(table.days.length, 3, 'all-blank holiday rows are skipped');
  const closes = new Map([['2024-01-10', 40_000], ['2024-01-11', 50_000], ['2024-01-12', 25_000], ['2024-01-16', 100_000]]);
  const { ibit, gbtc, etf } = buildEtfCosts(table, closes);
  // 2,000 BTC at 50k; selling $50m at 25k removes all 2,000 BTC.
  assert.deepEqual(ibit[0], ['2024-01-11', 50_000, 2_000]);
  assert.equal(ibit.find(([day]) => day === '2024-01-12'), undefined, 'empty holding has no cost');
  assert.deepEqual(ibit.at(-1), ['2024-01-16', 100_000, 2_000]);
  // GBTC starts with its pre-ETF coins at the 10 Jan close.
  assert.deepEqual(gbtc[0], ['2024-01-11', 40_000, 619_220]);
  const [, cost, held] = etf[0];
  assert.equal(held, 621_220);
  assert.ok(Math.abs(cost - (619_220 * 40_000 + 100e6) / 621_220) < 0.01);
});

test('an outflow does not move the average', () => {
  const table = parseFarsideCsv(csv(['2024-01-11,100,,,,100', '2024-01-12,-20,,,,-20']));
  const closes = new Map([['2024-01-10', 1], ['2024-01-11', 50_000], ['2024-01-12', 40_000]]);
  const { ibit } = buildEtfCosts(table, closes);
  assert.deepEqual(ibit.at(-1), ['2024-01-12', 50_000, 1_500]);
});

test('the Mini Trust spin-off moves coins out of GBTC at its average', () => {
  const table = parseFarsideCsv(csv(['2024-01-11,0,0,0,0,0', '2024-07-31,0,0,0,0,0']));
  const closes = new Map([['2024-01-10', 40_000], ['2024-01-11', 1], ['2024-07-31', 1]]);
  const { gbtc, etf } = buildEtfCosts(table, closes);
  assert.deepEqual(gbtc.at(-1), ['2024-07-31', 40_000, Math.round(619_220 - 26_935.83753443)]);
  assert.deepEqual(etf.at(-1), ['2024-07-31', 40_000, 619_220]);
});

test('the committed ETF file parses and matches its source CSV', () => {
  const file = parseEtfCostFile(JSON.parse(readFileSync(new URL('../public/btc-etf-costs.json', import.meta.url), 'utf8')));
  const table = parseFarsideCsv(readFileSync(new URL('../data/farside-btc-etf-flows.csv', import.meta.url), 'utf8'));
  assert.equal(file.lastFlow, table.days.at(-1).day);
  assert.equal(file.series.etf.at(-1)[0], table.days.at(-1).day);
});

test('Strategy ledger rows are sorted, deduplicated and validated', () => {
  const rows = parseStrategyLedger({ data: [
    { date: '2024-02-01', avg_btc_cost_usd: 30_000, btc_holdings: 200 },
    { date: '2024-01-01', avg_btc_cost_usd: 20_000, btc_holdings: 100 },
    { date: '2024-01-01', avg_btc_cost_usd: 21_000, btc_holdings: 150 },
    { date: 'bad', avg_btc_cost_usd: 1, btc_holdings: 1 },
    { date: '2024-03-01', avg_btc_cost_usd: null, btc_holdings: 1 },
  ] });
  assert.deepEqual(rows, [['2024-01-01', 21_000, 150], ['2024-02-01', 30_000, 200]]);
  assert.ok(validStrategyRows(rows));
  assert.ok(!validStrategyRows([...rows].reverse()));
  assert.throws(() => parseStrategyLedger({ data: [] }));
});
