import type { UTCTimestamp } from 'lightweight-charts';
import { contractSymbol, fetchKlines, isFuturesSymbol } from './markets';
import { candleClose, isCustomInterval, sourceInterval, type Interval } from './timeframes';
import { mergeIntoBuckets } from './custom-candles';
import { annualCandles } from './annual-candles';

export { intervals, type Interval } from './timeframes';
const historySize = 500;
const refreshMs = 12_000;
const streamUrl = 'wss://data-stream.binance.vision/ws/';
// Futures market data moved to the /market route; the bare /ws/ route no longer streams klines.
const futuresStreamUrl = 'wss://fstream.binance.com/market/ws/';

export interface Candle {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closed?: boolean;
}

export type FeedStatus = 'loading' | 'polling' | 'live' | 'reference' | 'reconnecting' | 'offline' | 'error';
export type HistoryStatus = 'idle' | 'loading' | 'end' | 'error';

export interface FeedView {
  status: (status: FeedStatus) => void;
  history: (candles: Candle[], receivedAt?: number) => void;
  historyStatus: (status: HistoryStatus) => void;
  candle: (candle: Candle, receivedAt: number) => void;
}

export function parseCandle(values: unknown[]): Candle | undefined {
  const numbers = values.slice(0, 6).map((value) =>
    typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN);
  if (numbers.length !== 6 || !numbers.every(Number.isFinite)) return;
  const [milliseconds, open, high, low, close, volume] = numbers;
  const time = milliseconds / 1_000;
  if (!Number.isSafeInteger(time) || time <= 0 || low <= 0 || low > Math.min(open, close)
      || high < Math.max(open, close) || volume < 0) return;
  return { time: time as UTCTimestamp, open, high, low, close, volume };
}

function parseStream(data: string, symbol: string, interval: Interval): Candle | undefined {
  try {
    const event = JSON.parse(data);
    const row = event?.k;
    if (event?.e !== 'kline' || event.s !== contractSymbol(symbol) || row?.i !== interval) return;
    const candle = parseCandle([row.t, row.o, row.h, row.l, row.c, row.v]);
    if (candle) candle.closed = row.x === true;
    return candle;
  } catch {
    return;
  }
}

function mergeCandles(older: Candle[], updates: Candle[]) {
  const unique = new Map(older.map((candle) => [candle.time, candle]));
  for (const candle of updates) unique.set(candle.time, candle);
  return Array.from(unique.values()).sort((first, second) => first.time - second.time);
}

export class BinanceFeed {
  private symbol = 'BTCUSDT';
  private interval: Interval = '1h';
  private generation = 0;
  private socket?: WebSocket;
  private timer?: ReturnType<typeof setInterval>;
  private request?: AbortController;
  private olderRequest?: AbortController;
  private olderStatus: HistoryStatus = 'idle';
  private candles: Candle[] = [];
  private lastStreamAt = 0;
  private socketStartedAt = 0;
  private lastAttemptAt = 0;
  private streamRevision = 0;
  private latestStream?: Candle;
  /** The last page returned fewer source candles than asked for: the listing starts there. */
  private pageShort = false;

  constructor(private readonly view: FeedView) {}

  select(symbol: string, interval: Interval) {
    this.symbol = symbol;
    this.interval = interval;
    this.candles = [];
    this.setHistoryStatus('idle');
    this.reconnect();
  }

  stop() {
    this.disconnect();
    this.candles = [];
  }

  reconnect() {
    this.disconnect();
    if (!navigator.onLine) {
      this.view.status('offline');
      return;
    }
    this.view.status(this.candles.length ? 'reconnecting' : 'loading');
    const generation = this.generation;
    void this.refresh(generation);
    this.timer = setInterval(() => this.tick(generation), refreshMs);
  }

  resume() {
    if (Date.now() - Math.max(this.lastStreamAt, this.lastAttemptAt) > refreshMs) {
      this.reconnect();
    }
  }

  async loadOlder(force = false) {
    const before = this.candles[0]?.time;
    if (!navigator.onLine || !before || this.olderRequest || this.olderStatus === 'end'
        || (this.olderStatus === 'error' && !force)) return;
    const request = new AbortController();
    this.olderRequest = request;
    this.setHistoryStatus('loading');
    try {
      const older = await this.getCandles(request.signal, before * 1_000 - 1);
      if (this.olderRequest !== request || this.candles[0]?.time !== before) return;
      if (older.some((candle) => candle.time >= before)) throw new Error('Invalid history boundary');
      if (older.length) {
        this.candles = older.concat(this.candles);
        this.view.history(this.candles);
      }
      this.setHistoryStatus(this.pageShort ? 'end' : 'idle');
    } catch {
      if (this.olderRequest === request) this.setHistoryStatus('error');
    } finally {
      if (this.olderRequest === request) {
        this.olderRequest = undefined;
        if (this.olderStatus === 'loading') this.setHistoryStatus('idle');
      }
    }
  }

  private setHistoryStatus(status: HistoryStatus) {
    this.olderStatus = status;
    this.view.historyStatus(status);
  }

  private disconnect() {
    this.generation++;
    clearInterval(this.timer);
    this.request?.abort();
    this.request = undefined;
    this.olderRequest?.abort();
    this.olderRequest = undefined;
    if (this.olderStatus === 'loading') this.setHistoryStatus('idle');
    this.closeSocket();
    this.latestStream = undefined;
    this.lastAttemptAt = 0;
  }

  private closeSocket() {
    const socket = this.socket;
    this.socket = undefined;
    this.lastStreamAt = 0;
    socket?.close();
  }

  private tick(generation: number) {
    if (generation !== this.generation) return;
    if (!navigator.onLine) {
      this.reconnect();
      return;
    }
    const now = Date.now();
    if (this.socket && now - (this.lastStreamAt || this.socketStartedAt) > refreshMs) {
      if (this.lastStreamAt) this.view.status('reconnecting');
      this.closeSocket();
    }
    if (!this.lastStreamAt && now - this.lastAttemptAt >= refreshMs - 100) {
      void this.refresh(generation);
    }
  }

  private async refresh(generation: number) {
    if (generation !== this.generation || this.request) return;
    const request = new AbortController();
    this.request = request;
    this.lastAttemptAt = Date.now();
    const revision = this.streamRevision;
    try {
      const candles = await this.getCandles(request.signal);
      if (generation !== this.generation) return;
      if (!candles.length) throw new Error('Missing Binance candles');
      const stream = this.latestStream;
      const latest = candles.at(-1)!;
      if (stream && (this.streamRevision !== revision || stream.time > latest.time)) {
        if (stream.time === latest.time) candles[candles.length - 1] = stream;
        if (stream.time === candleClose(latest.time, this.interval)) candles.push(stream);
      }
      const previous = this.candles.at(-1);
      if (!previous || candles.at(-1)!.time >= previous.time) {
        if (previous && candles[0].time > candleClose(previous.time, this.interval)) {
          this.olderRequest?.abort();
          this.olderRequest = undefined;
          this.setHistoryStatus('idle');
          this.candles = candles;
        } else {
          this.candles = mergeCandles(this.candles, candles);
        }
        this.view.history(this.candles, Date.now());
      }
      this.view.status(this.lastStreamAt ? 'live' : 'polling');
      // Merged intervals (1y and custom ones) have no stream of their own, so they refresh by polling.
      if (!this.socket && this.interval !== '1y' && !isCustomInterval(this.interval)) this.connectSocket(generation);
    } catch {
      if (generation === this.generation && !this.lastStreamAt) {
        this.view.status(this.candles.length ? 'reconnecting' : 'error');
      }
    } finally {
      if (request === this.request) this.request = undefined;
    }
  }

  private async getCandles(signal: AbortSignal, endTime?: number): Promise<Candle[]> {
    const custom = isCustomInterval(this.interval);
    // Custom intervals merge several source candles per bar, so first loads and older pages take Binance's maximum;
    // the 12-second polling refresh only needs the latest page.
    const limit = custom && (endTime !== undefined || !this.candles.length) ? 1_000 : historySize;
    const query = new URLSearchParams({
      symbol: this.symbol, interval: this.interval === '1y' ? '1M' : sourceInterval(this.interval), limit: String(limit),
    });
    if (endTime !== undefined) query.set('endTime', String(endTime));
    const requestedAt = Date.now();
    const rows: unknown = await fetchKlines(query, AbortSignal.any([signal, AbortSignal.timeout(9_000)]));
    if (!Array.isArray(rows)) throw new Error('Missing Binance candles');
    const candles = rows.map((row) => {
      if (!Array.isArray(row)) return;
      const candle = parseCandle(row);
      if (candle) candle.closed = Number.isFinite(row[6]) && row[6] < requestedAt;
      return candle;
    });
    if (!candles.every((row): row is Candle => Boolean(row))) throw new Error('Invalid Binance candles');
    if (candles.some((row, index) => index && row.time <= candles[index - 1].time)) {
      throw new Error('Unordered Binance candles');
    }
    const short = candles.length < limit;
    if (endTime !== undefined) this.pageShort = short;
    if (custom) return mergeIntoBuckets(candles, this.interval, sourceInterval(this.interval), short);
    return this.interval === '1y' ? annualCandles(candles) : candles;
  }

  private connectSocket(generation: number) {
    let socket: WebSocket;
    try {
      const base = isFuturesSymbol(this.symbol) ? futuresStreamUrl : streamUrl;
      socket = new WebSocket(`${base}${contractSymbol(this.symbol).toLowerCase()}@kline_${this.interval}`);
    } catch {
      return;
    }
    this.socket = socket;
    this.socketStartedAt = Date.now();
    socket.addEventListener('message', (event) => {
      if (socket !== this.socket || typeof event.data !== 'string') return;
      const candle = parseStream(event.data, this.symbol, this.interval);
      const previous = this.candles.at(-1);
      if (!candle || !previous || candle.time < previous.time) return;
      this.latestStream = candle;
      this.streamRevision++;
      if (candle.time > candleClose(previous.time, this.interval)) {
        this.lastStreamAt = 0;
        this.view.status('reconnecting');
        if (Date.now() - this.lastAttemptAt >= refreshMs - 100) void this.refresh(generation);
        return;
      }
      const receivedAt = Date.now();
      this.lastStreamAt = receivedAt;
      if (candle.time === previous.time) {
        this.candles[this.candles.length - 1] = candle;
      } else {
        this.candles.push(candle);
      }
      this.view.candle(candle, receivedAt);
      this.view.status('live');
    });
    socket.addEventListener('close', () => {
      if (socket !== this.socket) return;
      this.socket = undefined;
      if (!this.lastStreamAt) return;
      this.lastStreamAt = 0;
      this.view.status('reconnecting');
      void this.refresh(generation);
    });
  }
}
