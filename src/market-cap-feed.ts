import type { FeedView, HistoryStatus } from './binance';
import { capCandles, capMarket, marketCapSourceUrl, parseRows, type MarketCapSample } from './market-cap';
import { intervals, type Interval } from './timeframes';

const refreshMs = 300_000;
const sampleGapMs = 600_000;

interface Page { samples: MarketCapSample[]; end: boolean; captured: boolean }

async function readPage(response: Response): Promise<Page> {
  if (!response.ok) throw new Error(`Market cap HTTP ${response.status}`);
  const body = await response.json();
  return { samples: parseRows(body?.samples), end: body?.end === true, captured: body?.captured === true };
}

async function loadPage(signal: AbortSignal, before?: number): Promise<Page> {
  const url = new URL('/api/market-cap', location.origin);
  if (before !== undefined) url.searchParams.set('before', String(before));
  return readPage(await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]), cache: 'no-store' }));
}

/** When the Site cannot reach CoinGecko, this browser fetches `/global` and the Worker checks the body before storing it. */
async function submitBrowserSample(signal: AbortSignal): Promise<Page> {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
  const source = await fetch(marketCapSourceUrl, { signal: timeout, headers: { Accept: 'application/json' } });
  if (!source.ok) throw new Error(`CoinGecko HTTP ${source.status}`);
  const body = JSON.stringify(await source.json());
  return readPage(await fetch(new URL('/api/market-cap', location.origin), {
    method: 'POST', signal: timeout, headers: { 'Content-Type': 'application/json' }, body,
  }));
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
  private submittedAt = 0;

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
      let page = await loadPage(request.signal);
      const newest = (page.samples.at(-1)?.time ?? 0) * 1_000;
      if (!page.captured && Date.now() - newest > sampleGapMs && Date.now() - this.submittedAt > sampleGapMs) {
        this.submittedAt = Date.now();
        page = await submitBrowserSample(request.signal).catch(() => page);
      }
      if (request !== this.request) return;
      if (!page.samples.length) throw new Error('No market cap samples yet');
      const merged = new Map(this.samples.map((sample) => [sample.time, sample]));
      for (const sample of page.samples) merged.set(sample.time, sample);
      this.samples = [...merged.values()].sort((a, b) => a.time - b.time);
      this.view.history(this.candles(), this.checkedAt);
      this.view.status('polling');
    } catch {
      if (request === this.request) this.view.status(this.samples.length ? 'reconnecting' : 'error');
    } finally { if (request === this.request) this.request = undefined; }
  }
}
