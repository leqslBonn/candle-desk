import type { UTCTimestamp } from 'lightweight-charts';

const symbol = 'BTCUSDT';
const interval = '1h';
const hour = 3_600;
const historySize = 500;
const refreshMs = 12_000;
const restUrl = 'https://data-api.binance.vision/api/v3/klines';
const streamUrl = 'wss://data-stream.binance.vision/ws/btcusdt@kline_1h';

export interface Candle {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type FeedStatus = 'loading' | 'polling' | 'live' | 'reconnecting' | 'offline' | 'error';

interface FeedView {
  status: (status: FeedStatus) => void;
  history: (candles: Candle[], receivedAt: number) => void;
  candle: (candle: Candle, receivedAt: number) => void;
}

function parseCandle(values: unknown[]): Candle | undefined {
  const numbers = values.slice(0, 6).map((value) =>
    typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN);
  if (numbers.length !== 6 || !numbers.every(Number.isFinite)) return;
  const [milliseconds, open, high, low, close, volume] = numbers;
  const time = milliseconds / 1_000;
  if (time <= 0 || time % hour !== 0 || low <= 0 || low > Math.min(open, close)
      || high < Math.max(open, close) || volume < 0) return;
  return { time: time as UTCTimestamp, open, high, low, close, volume };
}

function parseStream(data: string): Candle | undefined {
  try {
    const event = JSON.parse(data);
    const row = event?.k;
    if (event?.e !== 'kline' || event.s !== symbol || row?.i !== interval) return;
    return parseCandle([row.t, row.o, row.h, row.l, row.c, row.v]);
  } catch {
    return;
  }
}

export class BinanceFeed {
  private generation = 0;
  private socket?: WebSocket;
  private timer?: ReturnType<typeof setInterval>;
  private request?: AbortController;
  private lastCandle?: Candle;
  private lastStreamAt = 0;
  private socketStartedAt = 0;
  private lastAttemptAt = 0;
  private streamRevision = 0;
  private latestStream?: Candle;

  constructor(private readonly view: FeedView) {}

  reconnect() {
    this.disconnect();
    if (!navigator.onLine) {
      this.view.status('offline');
      return;
    }
    this.view.status(this.lastCandle ? 'reconnecting' : 'loading');
    const generation = this.generation;
    void this.refresh(generation);
    this.timer = setInterval(() => this.tick(generation), refreshMs);
  }

  resume() {
    if (Date.now() - Math.max(this.lastStreamAt, this.lastAttemptAt) > refreshMs) {
      this.reconnect();
    }
  }

  private disconnect() {
    this.generation++;
    clearInterval(this.timer);
    this.request?.abort();
    this.request = undefined;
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
    const timeout = setTimeout(() => request.abort(), 9_000);
    try {
      const url = new URL(restUrl);
      url.search = new URLSearchParams({ symbol, interval, limit: String(historySize) }).toString();
      const response = await fetch(url, { signal: request.signal, cache: 'no-store' });
      if (!response.ok) throw new Error(`Binance HTTP ${response.status}`);
      const rows: unknown = await response.json();
      if (!Array.isArray(rows) || !rows.length) throw new Error('Missing Binance candles');
      const candles = rows.map((row) => Array.isArray(row) ? parseCandle(row) : undefined);
      if (!candles.every((row): row is Candle => Boolean(row))) throw new Error('Invalid Binance candles');
      if (candles.some((row, index) => index && row.time <= candles[index - 1].time)) {
        throw new Error('Unordered Binance candles');
      }
      if (generation !== this.generation) return;
      const stream = this.latestStream;
      const latest = candles.at(-1)!;
      if (stream && (this.streamRevision !== revision || stream.time > latest.time)) {
        if (stream.time === latest.time) candles[candles.length - 1] = stream;
        if (stream.time === latest.time + hour) candles.push(stream);
      }
      const current = candles.at(-1)!;
      if (!this.lastCandle || current.time >= this.lastCandle.time) {
        this.lastCandle = current;
        this.view.history(candles, Date.now());
      }
      this.view.status(this.lastStreamAt ? 'live' : 'polling');
      if (!this.socket) this.connectSocket(generation);
    } catch {
      if (generation === this.generation && !this.lastStreamAt) {
        this.view.status(this.lastCandle ? 'reconnecting' : 'error');
      }
    } finally {
      clearTimeout(timeout);
      if (request === this.request) this.request = undefined;
    }
  }

  private connectSocket(generation: number) {
    let socket: WebSocket;
    try {
      socket = new WebSocket(streamUrl);
    } catch {
      return;
    }
    this.socket = socket;
    this.socketStartedAt = Date.now();
    socket.addEventListener('message', (event) => {
      if (socket !== this.socket || typeof event.data !== 'string') return;
      const candle = parseStream(event.data);
      if (!candle || !this.lastCandle || candle.time < this.lastCandle.time) return;
      this.latestStream = candle;
      this.streamRevision++;
      if (candle.time > this.lastCandle.time + hour) {
        this.lastStreamAt = 0;
        this.view.status('reconnecting');
        if (Date.now() - this.lastAttemptAt >= refreshMs - 100) void this.refresh(generation);
        return;
      }
      const receivedAt = Date.now();
      this.lastStreamAt = receivedAt;
      this.lastCandle = candle;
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
