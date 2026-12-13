import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { Candle } from './binance';
import { candleClose, type Interval } from './timeframes';
import { chartColors } from './chart-theme';

export interface CountdownState {
  bar?: Candle;
  interval: Interval;
  live: boolean;
}

function closeTime({ bar, interval }: CountdownState) {
  return bar ? candleClose(bar.time, interval) : undefined;
}

export function countdownText(remaining: number) {
  const pad = (value: number) => String(value).padStart(2, '0');
  const days = Math.floor(remaining / 86_400);
  const hours = Math.floor(remaining % 86_400 / 3_600);
  const minutes = Math.floor(remaining % 3_600 / 60);
  const seconds = remaining % 60;
  if (days) return `${days}d ${hours}h`;
  return hours ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

// TradingView shows the time left in the current candle just under the last-price label on the price axis.
export function bindBarCountdown(chart: IChartApi, series: ISeriesApi<'Candlestick'>, host: HTMLElement, state: () => CountdownState) {
  const label = document.createElement('div');
  label.className = 'bar-countdown';
  label.setAttribute('aria-hidden', 'true');
  label.hidden = true;
  host.append(label);

  function paint() {
    const current = state();
    const close = closeTime(current);
    const y = current.bar ? series.priceToCoordinate(current.bar.close) : null;
    const width = chart.priceScale('right').width();
    const remaining = close === undefined ? 0 : Math.floor(close - Date.now() / 1_000);
    const height = chart.paneSize(0).height;
    if (!current.live || !current.bar || y === null || !width || remaining <= 0 || y < 0 || y > height - 24) {
      label.hidden = true;
      return;
    }
    label.hidden = false;
    label.textContent = countdownText(remaining);
    label.style.width = `${width}px`;
    label.style.top = `${Math.round(y + 9)}px`;
    label.style.background = current.bar.close >= current.bar.open ? chartColors.up : chartColors.down;
  }

  setInterval(paint, 1_000);
  chart.timeScale().subscribeVisibleLogicalRangeChange(paint);
  chart.subscribeCrosshairMove(paint);
  return { refresh: paint };
}
