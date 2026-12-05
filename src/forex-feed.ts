import type { UTCTimestamp } from 'lightweight-charts';
import type { Candle, FeedView, HistoryStatus } from './binance';
import { forexMarket } from './fx-markets';
import type { Interval } from './timeframes';

const pageSize = 500;
const millisecondsPerDay = 86_400_000;

function cells(row: string) {
  const values: string[] = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < row.length; index++) {
    const char = row[index];
    if (char === '"') {
      if (quoted && row[index + 1] === '"') { value += '"'; index++; }
      else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      values.push(value);
      value = '';
    } else value += char;
  }
  values.push(value);
  return values;
}

export function parseRates(csv: string, annual = false): Candle[] {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const columns = cells(header.replace(/^\uFEFF/, ''));
  const dateIndex = columns.indexOf('TIME_PERIOD');
  const priceIndex = columns.indexOf('OBS_VALUE');
  if (dateIndex < 0 || priceIndex < 0) throw new Error('Missing ECB rate columns');
  const data = new Map<UTCTimestamp, Candle>();
  for (const row of rows) {
    const values = cells(row);
    const period = values[dateIndex];
    const date = annual && /^\d{4}$/.test(period) ? `${period}-01-01` : period;
    const dateMs = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date) : NaN;
    const rate = Number(values[priceIndex]);
    if (!Number.isFinite(dateMs) || new Date(dateMs).toISOString().slice(0, 10) !== date
        || !Number.isFinite(rate) || rate <= 0) continue;
    const time = (dateMs / 1_000) as UTCTimestamp;
    // The chart's timeline also serves single daily reference observations.
    data.set(time, { time, open: rate, high: rate, low: rate, close: rate, volume: 0 });
  }
  return [...data.values()].sort((a, b) => a.time - b.time);
}

export class ForexFeed {
  private symbol?: string;
  private annual = false;
  private candles: Candle[] = [];
  private request?: AbortController;
  private older?: AbortController;
  private timer?: ReturnType<typeof setInterval>;
  private olderStatus: HistoryStatus = 'idle';
  private checkedAt = 0;

  constructor(private readonly view: FeedView) {}

  select(symbol: string, interval: Interval) {
    this.stop();
    this.symbol = symbol;
    this.annual = interval === '1y';
    this.setOlder('idle');
    this.reconnect();
  }

  stop() {
    this.cancel();
    this.symbol = undefined;
    this.candles = [];
    this.checkedAt = 0;
  }

  reconnect() {
    this.cancel();
    if (!this.symbol) return;
    if (!navigator.onLine) { this.view.status('offline'); return; }
    this.view.status(this.candles.length ? 'reconnecting' : 'loading');
    void this.refresh();
    this.timer = setInterval(() => { if (!document.hidden) void this.refresh(); }, 300_000);
  }

  resume() {
    if (this.symbol && Date.now() - this.checkedAt > 300_000 && !this.request) this.reconnect();
  }

  async loadOlder(force = false) {
    const before = this.candles[0]?.time;
    if (!before || this.older || this.olderStatus === 'end' || !navigator.onLine
        || (this.olderStatus === 'error' && !force)) return;
    const request = new AbortController();
    this.older = request;
    this.setOlder('loading');
    try {
      const rows = await this.download(request.signal, before);
      if (request !== this.older) return;
      const older = rows.filter(({ time }) => time < before);
      if (older.length) {
        this.candles = older.concat(this.candles);
        this.view.history(this.candles);
      }
      this.setOlder(older.length < pageSize ? 'end' : 'idle');
    } catch {
      if (request === this.older) this.setOlder('error');
    } finally { if (request === this.older) this.older = undefined; }
  }

  private cancel() {
    this.request?.abort();
    this.older?.abort();
    this.request = this.older = undefined;
    clearInterval(this.timer);
    if (this.olderStatus === 'loading') this.setOlder('idle');
  }

  private setOlder(status: HistoryStatus) {
    this.olderStatus = status;
    this.view.historyStatus(status);
  }

  private async refresh() {
    if (!this.symbol || this.request || !navigator.onLine) return;
    const request = new AbortController();
    this.request = request;
    this.checkedAt = Date.now();
    try {
      const rows = await this.download(request.signal);
      if (request !== this.request) return;
      if (!rows.length) throw new Error('No ECB rates');
      const merged = new Map(this.candles.map((candle) => [candle.time, candle]));
      for (const row of rows) merged.set(row.time, row);
      this.candles = [...merged.values()].sort((a, b) => a.time - b.time);
      this.view.history(this.candles, this.checkedAt);
      this.view.status('reference');
    } catch {
      if (request === this.request) this.view.status(this.candles.length ? 'reconnecting' : 'error');
    } finally { if (request === this.request) this.request = undefined; }
  }

  private async download(signal: AbortSignal, before?: number) {
    const quote = forexMarket(this.symbol)?.quote;
    if (!quote) throw new Error('Unknown ECB pair');
    const url = new URL(`https://data-api.ecb.europa.eu/service/data/EXR/${this.annual ? 'A' : 'D'}.${quote}.EUR.SP00.${this.annual ? 'E' : 'A'}`);
    url.search = new URLSearchParams({ format: 'csvdata', lastNObservations: String(pageSize) }).toString();
    if (before !== undefined) {
      const prior = new Date(before * 1_000 - millisecondsPerDay).toISOString();
      url.searchParams.set('endPeriod', prior.slice(0, this.annual ? 4 : 10));
    }
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]) });
    if (before !== undefined && response.status === 404) return [];
    if (!response.ok) throw new Error(`ECB HTTP ${response.status}`);
    return parseRates(await response.text(), this.annual);
  }
}
