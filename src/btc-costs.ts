import type { DailyPoint } from './mvrv';

export const btcCostKeys = ['mean', 'sth', 'lth'] as const;
export type BtcCostKey = typeof btcCostKeys[number];
export type BtcCosts = Record<BtcCostKey, DailyPoint[]>;

const sources = ['true_market_mean', 'sth_realized_price', 'lth_realized_price'];
const endpoint = 'https://bitview.space/api/series/bulk';
const isoDay = /^\d{4}-\d{2}-\d{2}$/;

function column(input: unknown) {
  if (!input || typeof input !== 'object') throw new Error('Invalid Bitview series');
  const { start, data } = input as { start: number; data: unknown };
  if (!Number.isSafeInteger(start) || start < 0 || !Array.isArray(data)) throw new Error('Invalid Bitview series');
  return { start, data: data as unknown[] };
}

export function parseBtcCosts(payload: unknown, now = Date.now()): BtcCosts {
  if (!Array.isArray(payload) || payload.length !== btcCostKeys.length + 1) throw new Error('Incomplete Bitview response');
  const dates = column(payload[0]);
  const today = new Date(now).toISOString().slice(0, 10);
  const costs: BtcCosts = { mean: [], sth: [], lth: [] };
  for (const [position, key] of btcCostKeys.entries()) {
    const values = column(payload[position + 1]);
    dates.data.forEach((value, index) => {
      if (typeof value !== 'string' || !isoDay.test(value) || value >= today) return;
      const price = values.data[dates.start + index - values.start];
      if (typeof price !== 'number' || price <= 0 || !Number.isFinite(price)) return;
      const day = Date.parse(value + 'T00:00:00Z') / 1_000;
      if (Number.isSafeInteger(day) && day > (costs[key].at(-1)?.day ?? 0)) costs[key].push({ day, value: price });
    });
    if (!costs[key].length) throw new Error('Missing completed Bitview observations');
  }
  return costs;
}

export async function loadBtcCosts() {
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    series: ['date', ...sources].join(','), index: 'day1', start: '2016-01-01',
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000), credentials: 'omit' });
  if (!response.ok) throw new Error('Bitview is unavailable');
  const payload = await response.json();
  return { points: parseBtcCosts(payload), payload };
}
