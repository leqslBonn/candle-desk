import type { FeedView } from './binance';
import { setIsTrading, thaiCandles, thaiSource, validThaiBars, type ThaiBars } from './thai-candles';
import type { Interval } from './timeframes';

const refreshMs = 60_000;

async function loadBars(symbol: string, interval: Interval, signal: AbortSignal): Promise<ThaiBars> {
  const url = new URL('/api/thai-stock', location.origin);
  url.search = new URLSearchParams({ symbol, interval: thaiSource(interval) }).toString();
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) });
  if (!response.ok) throw new Error(`Thai stock HTTP ${response.status}`);
  const body: unknown = await response.json();
  if (!validThaiBars(body)) throw new Error('Invalid Thai stock candles');
  return body;
}

/** SET shares from Yahoo Finance, about 15 minutes late. One answer holds all the history Yahoo keeps. */
export class ThaiFeed {
  private symbol?: string;
  private interval: Interval = '1d';
  private bars?: ThaiBars;
  private request?: AbortController;
  private timer?: ReturnType<typeof setInterval>;
  private checkedAt = 0;
  private failed = false;

  constructor(private readonly view: FeedView) {}

  select(symbol: string, interval: Interval) {
    this.stop();
    this.symbol = symbol;
    this.interval = interval;
    this.view.historyStatus('idle');
    this.reconnect();
  }

  stop() {
    this.cancel();
    this.symbol = undefined;
    this.bars = undefined;
    this.checkedAt = 0;
    this.failed = false;
  }

  reconnect() {
    this.cancel();
    if (!this.symbol) return;
    if (!navigator.onLine) { this.view.status('offline'); return; }
    this.view.status(this.bars ? 'reconnecting' : 'loading');
    void this.refresh();
    this.timer = setInterval(() => {
      if (!document.hidden && (this.failed || setIsTrading(Date.now()))) void this.refresh();
    }, refreshMs);
  }

  resume() {
    if (this.symbol && Date.now() - this.checkedAt > refreshMs && !this.request) this.reconnect();
  }

  /** Nothing older exists: the first answer already reaches as far back as Yahoo goes. */
  async loadOlder(_force = false) {}

  private cancel() {
    this.request?.abort();
    this.request = undefined;
    clearInterval(this.timer);
  }

  private async refresh() {
    if (!this.symbol || this.request || !navigator.onLine) return;
    const request = new AbortController();
    this.request = request;
    this.checkedAt = Date.now();
    try {
      const bars = await loadBars(this.symbol, this.interval, request.signal);
      if (request !== this.request) return;
      this.bars = bars;
      this.failed = false;
      this.view.history(thaiCandles(bars.rows, this.interval), bars.marketTime * 1_000);
      this.view.status('polling');
    } catch {
      if (request !== this.request) return;
      this.failed = true;
      this.view.status(this.bars ? 'reconnecting' : 'error');
    } finally { if (request === this.request) this.request = undefined; }
  }
}
