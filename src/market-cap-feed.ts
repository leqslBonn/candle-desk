import type { FeedView, HistoryStatus } from './binance';
import { capCandles, capMarket, parseRows, type MarketCapSample } from './market-cap';
import { intervals, type Interval } from './timeframes';

const refreshMs = 300_000;
const staleAfterMs = 1_200_000;

interface Page { samples: MarketCapSample[]; end: boolean }

async function loadPage(signal: AbortSignal, before?: number): Promise<Page> {
  const url = new URL('/api/market-cap', location.origin);
  if (before !== undefined) url.searchParams.set('before', String(before));
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]), cache: 'no-store' });
  if (!response.ok) throw new Error(`Market cap HTTP ${response.status}`);
  const body = await response.json();
  return { samples: parseRows(body?.samples), end: body?.end === true };
}

/** TOTAL, TOTAL2 and TOTAL3 bars built from the CoinGecko samples Candle Desk has stored. */
export class MarketCapFeed {
  private symbol?: string;
  private interval: Interval = '1d';
  private samples: MarketCapSample[] = [];
  private request?: AbortController;
  private older?: AbortController;
  private timer?: ReturnType<typeof setInterval>;
  private olderStatus: HistoryStatus = 'idle';
  private checkedAt = 0;

  constructor(private readonly view: FeedView) {}

  select(symbol: string, interval: Interval) {
    this.stop();
    this.symbol = capMarket(symbol)?.symbol;
    this.interval = interval;
    this.setOlder('idle');
    this.reconnect();
  }

  stop() {
    this.cancel();
    this.symbol = undefined;
    this.samples = [];
    this.checkedAt = 0;
  }

  reconnect() {
    this.cancel();
    if (!this.symbol) return;
    if (!navigator.onLine) { this.view.status('offline'); return; }
    this.view.status(this.samples.length ? 'reconnecting' : 'loading');
    void this.refresh();
    this.timer = setInterval(() => { if (!document.hidden) void this.refresh(); }, refreshMs);
  }

  resume() {
    if (this.symbol && Date.now() - this.checkedAt > refreshMs && !this.request) this.reconnect();
  }

  async loadOlder(force = false) {
    const before = this.samples[0]?.time;
    if (!before || this.older || this.olderStatus === 'end' || !navigator.onLine
        || (this.olderStatus === 'error' && !force)) return;
    const request = new AbortController();
    this.older = request;
    this.setOlder('loading');
    try {
      const page = await loadPage(request.signal, before);
      if (request !== this.older) return;
      const older = page.samples.filter(({ time }) => time < before);
      if (older.length) {
        this.samples = older.concat(this.samples);
        this.view.history(this.candles());
      }
      this.setOlder(page.end || !older.length ? 'end' : 'idle');
    } catch {
      if (request === this.older) this.setOlder('error');
    } finally { if (request === this.older) this.older = undefined; }
  }

  private candles() {
    return capCandles(this.samples, this.symbol!, this.interval, intervals[this.interval].seconds);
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
      const page = await loadPage(request.signal);
      if (request !== this.request) return;
      if (!page.samples.length) throw new Error('No market cap samples yet');
      const merged = new Map(this.samples.map((sample) => [sample.time, sample]));
      for (const sample of page.samples) merged.set(sample.time, sample);
      this.samples = [...merged.values()].sort((a, b) => a.time - b.time);
      const newest = this.samples.at(-1)!.time * 1_000;
      this.view.history(this.candles(), newest);
      this.view.status(Date.now() - newest <= staleAfterMs ? 'polling' : 'reconnecting');
    } catch {
      if (request === this.request) this.view.status(this.samples.length ? 'reconnecting' : 'error');
    } finally { if (request === this.request) this.request = undefined; }
  }
}
