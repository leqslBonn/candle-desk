import { uiText } from './language';
import { CandlestickSeries, createChart, type IChartApi, type ISeriesApi } from 'lightweight-charts';
import { BinanceFeed, type Interval } from './binance';
import { chartAppearance, chartColors } from './chart-theme';
import { formatPrice } from './market-picker';
import { bitcoin, hasBinanceBars, type Market } from './markets';
import { isForex, pairName } from './fx-markets';
import { isInterval, quickIntervals } from './timeframes';
import type { LayoutChart } from './state-schema';
import { enablePricePan } from './price-pan';

export function bindSecondChart(actions: { primary(): Market; find(symbol: string): Market | undefined }) {
  const button = document.querySelector<HTMLButtonElement>('#second-toggle')!;
  const section = document.getElementById('second-panel')!;
  const grid = document.getElementById('chart-panes-grid')!;
  const plot = document.getElementById('second-chart')!;
  const form = document.querySelector<HTMLFormElement>('#second-chart-form')!;
  const input = document.querySelector<HTMLInputElement>('#second-symbol')!;
  const period = document.querySelector<HTMLSelectElement>('#second-interval')!;
  const quote = document.getElementById('second-quote')!;
  let chart: IChartApi | undefined;
  let series: ISeriesApi<'Candlestick'> | undefined;
  let selected: { market: Market; interval: Interval } | undefined;
  let paused = false;
  const feed = new BinanceFeed({
    status(value) {
      if (value === 'loading' || value === 'error' || value === 'offline') {
        quote.textContent = value === 'loading' ? uiText('กำลังโหลดกราฟที่สอง…', "Loading the second chart…") : uiText('กราฟที่สองกำลังรอข้อมูล', "Waiting for second chart data");
      }
    },
    history(candles) {
      series?.setData(candles);
      const last = candles.at(-1);
      if (last) price(last.close);
    },
    historyStatus() {},
    candle(candle) {
      series?.update(candle);
      price(candle.close);
    },
  });
  for (const interval of quickIntervals) period.add(new Option(interval, interval));
  period.value = '1d';

  function price(value: number) {
    if (selected) quote.textContent = `${pairName(selected.market)} · ${formatPrice(value, selected.market.digits)}`;
  }

  function updateVisibility() {
    const visible = Boolean(selected) && !paused;
    section.hidden = !visible;
    grid.classList.toggle('has-second-chart', visible);
    button.disabled = paused;
    button.setAttribute('aria-pressed', String(Boolean(selected)));
  }

  function set(next?: { market: Market; interval: Interval }) {
    if (!next) {
      feed.stop();
      chart?.remove();
      chart = undefined;
      series = undefined;
      selected = undefined;
      updateVisibility();
      return;
    }
    input.value = next.market.symbol;
    if (!Array.from(period.options).some((option) => option.value === next.interval)) period.add(new Option(next.interval, next.interval));
    period.value = next.interval;
    if (selected?.market.symbol === next.market.symbol && selected.interval === next.interval) return;
    selected = next;
    updateVisibility();
    if (!chart) {
      const appearance = chartAppearance();
      chart = createChart(plot, {
        ...appearance, autoSize: true, handleScroll: { vertTouchDrag: true },
        layout: { ...appearance.layout, attributionLogo: false },
        timeScale: { ...appearance.timeScale, lockVisibleTimeRangeOnResize: true },
      });
      enablePricePan(chart);
      series = chart.addSeries(CandlestickSeries, {
        upColor: chartColors.up, downColor: chartColors.down, borderVisible: false,
        wickUpColor: chartColors.up, wickDownColor: chartColors.down,
      });
      chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (range && range.from < 20) void feed.loadOlder();
      });
    }
    const { market, interval } = next;
    series?.applyOptions({ priceFormat: { type: 'price', precision: market.digits, minMove: market.tick } });
    series?.setData([]);
    chart.priceScale('right').setAutoScale(true);
    chart.timeScale().resetTimeScale();
    chart.timeScale().applyOptions({ timeVisible: interval.endsWith('m') || interval.endsWith('h'), secondsVisible: false });
    plot.setAttribute('aria-label', uiText(`กราฟที่สอง ${pairName(market)} ${interval}`, `${pairName(market)} ${interval} second chart`));
    if (!paused) feed.select(market.symbol, interval);
  }

  button.addEventListener('click', () => {
    if (selected) { set(); return; }
    const market = actions.primary();
    set({ market: hasBinanceBars(market) ? market : bitcoin, interval: '1d' });
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const symbol = input.value.trim().toUpperCase().replace(/[\s/_-]/g, '');
    const market = symbol === bitcoin.symbol || symbol === bitcoin.base ? bitcoin : actions.find(symbol);
    if (!market || isForex(market)) { quote.textContent = uiText('ไม่พบคู่ Binance Spot ที่เลือก', "Binance Spot pair not found."); return; }
    if (isInterval(period.value)) set({ market, interval: period.value });
  });
  window.addEventListener('online', () => { if (selected && !paused) feed.reconnect(); });
  window.addEventListener('offline', () => { if (selected && !paused) feed.reconnect(); });
  document.addEventListener('visibilitychange', () => { if (selected && !paused && !document.hidden) feed.resume(); });

  return {
    set,
    applyTheme() { chart?.applyOptions(chartAppearance()); },
    setReplay(active: boolean) {
      if (active === paused) return;
      paused = active;
      updateVisibility();
      if (!selected) return;
      if (active) feed.stop();
      else feed.select(selected.market.symbol, selected.interval);
    },
    snapshot(): LayoutChart | undefined {
      return selected && { symbol: selected.market.symbol, interval: selected.interval };
    },
  };
}
