import { BinanceFeed, type Candle, type FeedStatus, type FeedView, type HistoryStatus, type Interval } from './binance';
import { combineRatio, olderStatus, ratioCandle, ratioLegs, worstStatus } from './ratio';

interface Leg {
  feed: BinanceFeed;
  bars: Map<number, Candle>;
  status: FeedStatus;
  older: HistoryStatus;
}

function firstTime(leg: Leg) {
  return leg.bars.keys().next().value as number | undefined;
}

/** Streams two Binance USDT legs and reports their quotient on shared bar times. */
export class RatioFeed {
  private readonly legs: [Leg, Leg];
  private active = false;
  private lastTime = 0;

  constructor(private readonly view: FeedView) {
    this.legs = [this.createLeg(), this.createLeg()];
  }

  select(symbol: string, interval: Interval) {
    this.stop();
    const symbols = ratioLegs(symbol);
    this.active = true;
    if (!symbols) {
      this.view.status('error');
      return;
    }
    this.legs.forEach((leg, index) => leg.feed.select(symbols[index], interval));
  }

  stop() {
    this.active = false;
    this.lastTime = 0;
    for (const leg of this.legs) {
      leg.feed.stop();
      leg.bars = new Map();
      leg.status = 'loading';
      leg.older = 'idle';
    }
  }

  reconnect() {
    if (this.active) for (const leg of this.legs) leg.feed.reconnect();
  }

  resume() {
    if (this.active) for (const leg of this.legs) leg.feed.resume();
  }

  async loadOlder(force = false) {
    const [first, second] = this.legs.map(firstTime);
    if (!this.active || first === undefined || second === undefined) return;
    const limiting = first === second ? this.legs : [this.legs[first > second ? 0 : 1]];
    await Promise.all(limiting.map((leg) => leg.feed.loadOlder(force)));
  }

  private createLeg(): Leg {
    const leg = { bars: new Map(), status: 'loading', older: 'idle' } as Leg;
    leg.feed = new BinanceFeed({
      status: (status) => {
        leg.status = status;
        if (this.active) this.view.status(worstStatus(this.legs[0].status, this.legs[1].status));
      },
      history: (candles, receivedAt) => {
        leg.bars = new Map(candles.map((candle) => [candle.time, candle]));
        if (this.active) this.emitHistory(receivedAt);
      },
      historyStatus: (status) => {
        leg.older = status;
        if (this.active) {
          this.view.historyStatus(olderStatus(this.legs.map((item) => ({ first: firstTime(item), older: item.older }))));
        }
      },
      candle: (candle, receivedAt) => {
        leg.bars.set(candle.time, candle);
        if (this.active) this.emitCandle(candle.time, receivedAt);
      },
    });
    return leg;
  }

  private emitHistory(receivedAt?: number) {
    const bars = combineRatio(this.legs[0].bars, this.legs[1].bars);
    if (!bars.length) return;
    this.lastTime = bars.at(-1)!.time;
    this.view.history(bars, receivedAt);
  }

  private emitCandle(time: number, receivedAt: number) {
    const [first, second] = this.legs.map((leg) => leg.bars.get(time));
    if (!this.lastTime || !first || !second || time < this.lastTime) return;
    const candle = ratioCandle(first, second);
    if (!candle) return;
    this.lastTime = time;
    this.view.candle(candle, receivedAt);
  }
}
