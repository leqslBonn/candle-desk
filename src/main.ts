import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  TickMarkType,
  createChart,
  type Time,
} from 'lightweight-charts';
import { BinanceFeed, intervals, type Candle, type FeedStatus, type Interval } from './binance';
import { bindMarketPicker, direction, formatPrice, percent } from './market-picker';
import { bitcoin, type Market } from './markets';
import { DeskState } from './state-store';
import { bindDrawingTools } from './drawing-tools';
import { bindIndicators } from './indicators';
import { bindAdvancedStudies } from './advanced-studies';
import { bindChartView } from './chart-view';
import { bindComparison } from './comparison';
import { bindPriceAlerts } from './price-alerts';
import { bindReplay } from './replay';
import { isInterval, quickIntervals } from './timeframes';
import './style.css';

function element<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const zone = { timeZone: 'Asia/Bangkok', hourCycle: 'h23' } as const;
const fullDate = new Intl.DateTimeFormat('en-GB', { ...zone, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const clock = new Intl.DateTimeFormat('en-GB', { ...zone, hour: '2-digit', minute: '2-digit' });
const clockSeconds = new Intl.DateTimeFormat('en-GB', { ...zone, hour: '2-digit', minute: '2-digit', second: '2-digit' });
const month = new Intl.DateTimeFormat('en-GB', { ...zone, month: 'short' });
const day = new Intl.DateTimeFormat('en-GB', { ...zone, day: 'numeric', month: 'short' });
const year = new Intl.DateTimeFormat('en-GB', { ...zone, year: 'numeric' });

const chartElement = element('chart');
const chart = createChart(chartElement, {
  autoSize: true,
  layout: {
    background: { type: ColorType.Solid, color: '#142229' },
    textColor: '#a7b8bd',
    fontFamily: 'Segoe UI, system-ui, sans-serif',
    attributionLogo: false,
  },
  grid: { vertLines: { color: '#23363e' }, horzLines: { color: '#23363e' } },
  rightPriceScale: {
    borderColor: '#344952',
    scaleMargins: { top: 0.09, bottom: 0.25 },
    minimumWidth: 75,
  },
  crosshair: {
    mode: CrosshairMode.Normal,
    vertLine: { color: '#789095', labelBackgroundColor: '#465f64' },
    horzLine: { color: '#789095', labelBackgroundColor: '#465f64' },
  },
  timeScale: {
    borderColor: '#344952',
    timeVisible: true,
    secondsVisible: false,
    rightOffset: 5,
    tickMarkFormatter,
  },
  localization: { timeFormatter: (time: Time) => fullDate.format(asDate(time)) },
});

const colors = { up: '#61d1b0', down: '#f29993' };
const priceSeries = chart.addSeries(CandlestickSeries, {
  upColor: colors.up,
  downColor: colors.down,
  wickUpColor: colors.up,
  wickDownColor: colors.down,
  borderVisible: false,
  priceLineColor: '#e5bf70',
  priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
});
const volumeSeries = chart.addSeries(HistogramSeries, {
  priceScaleId: 'volume',
  priceFormat: { type: 'volume' },
  priceLineVisible: false,
  lastValueVisible: false,
});
volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.81, bottom: 0 } });

const volume = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
function asDate(time: Time) {
  if (typeof time === 'number') return new Date(time * 1_000);
  if (typeof time === 'string') return new Date(time);
  return new Date(Date.UTC(time.year, time.month - 1, time.day));
}

function tickMarkFormatter(time: Time, type: TickMarkType) {
  const date = asDate(time);
  if (type === TickMarkType.Year) return year.format(date);
  if (type === TickMarkType.Month) return month.format(date);
  if (type === TickMarkType.DayOfMonth) return day.format(date);
  return clock.format(date);
}

const price = element('price');
const change = element('change');
const connection = element('connection');
const statusLabel = element('status');
const updated = element('updated');
const empty = element('empty');
const retry = element<HTMLButtonElement>('retry');
const volumeToggle = element<HTMLButtonElement>('volume');
const reset = element<HTMLButtonElement>('reset');
const latestButton = element<HTMLButtonElement>('latest');
const olderTools = element('older-tools');
const olderStatus = element('older-status');
const olderRetry = element<HTMLButtonElement>('older-retry');
const intervalGroup = element('intervals');
const rangeStatus = element('range-status');
const initialParams = new URLSearchParams(location.search);
const initialInterval = initialParams.get('interval');
let desiredSymbol = initialParams.get('symbol')?.trim().toUpperCase();
let currentMarket = bitcoin;
let currentInterval: Interval = isInterval(initialInterval) ? initialInterval : '1h';
const desk = new DeskState();
const drawings = bindDrawingTools(chart, priceSeries, chartElement, desk);
const indicators = bindIndicators(chart, chartElement, (value) => formatPrice(value, currentMarket.digits));
const favoriteButton = element<HTMLButtonElement>('favorite-toggle');
const syncButton = element<HTMLButtonElement>('sync-status');
const syncLabels = {
  local: 'บันทึกบนเครื่องนี้', syncing: 'กำลังซิงก์', synced: 'ซิงก์แล้ว', pending: 'รอซิงก์',
};

function favoriteKey() { return `favorite:${currentMarket.symbol}`; }

function updateSavedState() {
  const favorite = desk.items()[favoriteKey()] === true;
  favoriteButton.setAttribute('aria-pressed', String(favorite));
  favoriteButton.setAttribute('aria-label', favorite ? 'นำออกจากรายการโปรด' : 'เพิ่มรายการโปรด');
  favoriteButton.title = favoriteButton.getAttribute('aria-label')!;
  syncButton.dataset.status = desk.status;
  syncButton.textContent = syncLabels[desk.status];
  syncButton.title = 'ซิงก์เส้น รายการโปรด และแจ้งเตือน';
}

desk.subscribe(updateSavedState);
favoriteButton.addEventListener('click', () => desk.write(favoriteKey(), desk.items()[favoriteKey()] ? null : true));
syncButton.addEventListener('click', () => void desk.sync());
const legend = {
  time: element('candle-time'),
  open: element('open'),
  high: element('high'),
  low: element('low'),
  close: element('close'),
  volume: element('candle-volume'),
};
reset.disabled = true;
latestButton.disabled = true;

let history = new Map<Time, Candle>();
let visibleBars: Candle[] = [];
let liveBars: Candle[] = [];
let liveReceivedAt = 0;
let liveStatus: FeedStatus = 'loading';
let rangeRequest = 0;
let last: Candle | undefined;
let selectedTime: Time | undefined;
const extraInterval = element<HTMLSelectElement>('extra-interval');
const advanced = bindAdvancedStudies(chart, chartElement, () => chartView.setData(visibleBars),
  (value) => formatPrice(value, currentMarket.digits));
const chartView = bindChartView(chart, priceSeries, (time) => advanced.barColor(time),
  () => ({ market: currentMarket, interval: currentInterval, candles: visibleBars }));
const alerts = bindPriceAlerts(desk, () => currentMarket);
const replay = bindReplay(chart, () => liveBars, {
  selection: drawings.setReplaySelection,
  render(candles) {
    rangeRequest++;
    selectedTime = undefined;
    paintHistory(candles, true);
    paintConnection();
    if (candles.length) showQuote(candles.at(-1)!);
  },
  step(candle) {
    appendVisible(candle);
    showQuote(candle);
  },
  resume() {
    selectedTime = undefined;
    paintHistory(liveBars, true);
    paintConnection();
    if (liveBars.length) showQuote(liveBars.at(-1)!, liveReceivedAt || undefined);
  },
});

function showCandle(candle: Candle) {
  legend.time.textContent = fullDate.format(asDate(candle.time));
  legend.open.textContent = formatPrice(candle.open, currentMarket.digits);
  legend.high.textContent = formatPrice(candle.high, currentMarket.digits);
  legend.low.textContent = formatPrice(candle.low, currentMarket.digits);
  legend.close.textContent = formatPrice(candle.close, currentMarket.digits);
  legend.volume.textContent = volume.format(candle.volume);
}

function showQuote(candle: Candle, receivedAt?: number) {
  last = candle;
  price.textContent = formatPrice(candle.close, currentMarket.digits);
  const relativeChange = (candle.close - candle.open) / candle.open;
  change.textContent = percent.format(relativeChange);
  change.dataset.direction = direction(relativeChange);
  updated.textContent = receivedAt === undefined ? 'ข้อมูล ณ แท่งที่เล่นถึง'
    : `อัปเดต ${clockSeconds.format(receivedAt)}`;
  showCandle((selectedTime && history.get(selectedTime)) || candle);
}

function volumePoint(candle: Candle) {
  return {
    time: candle.time,
    value: candle.volume,
    color: candle.close >= candle.open ? '#2b625a' : '#69474a',
  };
}

function showRecentRange() {
  rangeStatus.hidden = true;
  const end = history.size - 1;
  if (end < 1) return;
  const visibleBars = Math.min(90, Math.max(26, Math.floor(chartElement.clientWidth / 12)));
  chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, end - visibleBars + 1), to: end + 5 });
  chart.priceScale('right').applyOptions({ autoScale: true });
}

const statuses: Record<FeedStatus, string> = {
  loading: 'กำลังโหลดข้อมูล',
  polling: 'อัปเดตเป็นช่วง',
  live: 'ราคาสด',
  reconnecting: 'กำลังเชื่อมต่อใหม่',
  offline: 'ออฟไลน์',
  error: 'เชื่อม Binance ไม่ได้',
};

function paintConnection() {
  const playing = replay.active();
  const label = playing ? 'replay' : liveStatus;
  if (connection.dataset.status !== label) {
    connection.dataset.status = label;
    statusLabel.textContent = playing ? 'เล่นย้อนหลัง' : statuses[liveStatus];
  }
  retry.hidden = playing || !['offline', 'error', 'reconnecting'].includes(liveStatus);
}

function paintHistory(candles: readonly Candle[], resetView = false) {
  const oldest = history.keys().next().value;
  const viewport = chart.timeScale().getVisibleLogicalRange();
  const offset = oldest === undefined ? -1 : candles.findIndex(({ time }) => time === oldest);
  visibleBars = [...candles];
  history = new Map(candles.map((candle) => [candle.time, candle]));
  advanced.setData(visibleBars);
  chartView.setData(visibleBars);
  volumeSeries.setData(candles.map(volumePoint));
  drawings.setBars(visibleBars);
  drawings.setCutoff(replay.active() ? visibleBars.at(-1)?.time : undefined);
  indicators.setData(visibleBars);
  comparison.update();
  if (resetView || offset === -1) showRecentRange();
  else if (offset > 0 && viewport) {
    chart.timeScale().setVisibleLogicalRange({ from: viewport.from + offset, to: viewport.to + offset });
  }
  empty.hidden = candles.length > 0;
  reset.disabled = latestButton.disabled = !candles.length;
}

function appendVisible(candle: Candle) {
  history.set(candle.time, candle);
  if (visibleBars.at(-1)?.time === candle.time) visibleBars[visibleBars.length - 1] = candle;
  else visibleBars.push(candle);
  advanced.update(candle);
  chartView.update(candle);
  volumeSeries.update(volumePoint(candle));
  indicators.update(candle);
  if (replay.active()) drawings.setCutoff(candle.time);
  else comparison.update();
}

const feed = new BinanceFeed({
  status(status) {
    liveStatus = status;
    paintConnection();
    if (!last) {
      empty.textContent = status === 'error' || status === 'offline'
        ? 'ยังโหลดแท่งเทียนไม่ได้ ลองตรวจการเชื่อมต่อแล้วกดเชื่อมต่อใหม่'
        : 'กำลังโหลดแท่งเทียนจาก Binance…';
    }
  },
  history(candles, receivedAt) {
    liveBars = candles;
    if (receivedAt !== undefined) {
      liveReceivedAt = receivedAt;
      alerts.update(currentMarket.symbol, candles.at(-1)!.close);
    }
    if (replay.active()) return;
    paintHistory(candles);
    if (receivedAt !== undefined) showQuote(candles.at(-1)!, receivedAt);
    else if (last) showCandle((selectedTime && history.get(selectedTime)) || last);
  },
  historyStatus(status) {
    olderTools.hidden = replay.active() || status === 'idle';
    olderRetry.hidden = status !== 'error';
    olderStatus.textContent = status === 'loading' ? 'กำลังโหลดแท่งก่อนหน้า…'
      : status === 'error' ? 'โหลดแท่งก่อนหน้าไม่ได้'
        : status === 'end' ? 'ถึงแท่งแรกที่มีข้อมูลแล้ว' : '';
  },
  candle(candle, receivedAt) {
    liveReceivedAt = receivedAt;
    alerts.update(currentMarket.symbol, candle.close, true);
    if (replay.active()) return;
    appendVisible(candle);
    showQuote(candle, receivedAt);
  },
});

const picker = bindMarketPicker(desk, (market) => {
  desiredSymbol = undefined;
  if (market.symbol !== currentMarket.symbol) selectMarket(market, currentInterval);
}, (directory) => {
  if (!desiredSymbol) return;
  const market = directory.get(desiredSymbol) ?? bitcoin;
  desiredSymbol = undefined;
  if (market.symbol !== currentMarket.symbol) selectMarket(market, currentInterval);
  else updateChartLink();
});
const comparison = bindComparison(chart, chartElement, picker, () => ({
  market: currentMarket, interval: currentInterval, visible: visibleBars, replay: replay.active(),
}));

function updateChartLink() {
  const url = new URL(location.href);
  url.searchParams.set('symbol', currentMarket.symbol);
  url.searchParams.set('interval', currentInterval);
  window.history.replaceState(null, '', url);
}

function selectMarket(market: Market, interval: Interval) {
  replay.exit(false);
  rangeRequest++;
  rangeStatus.hidden = true;
  currentMarket = market;
  currentInterval = interval;
  const label = intervals[interval].label;
  document.title = `Candle Desk · ${market.base}/USDT`;
  element('market-base').textContent = market.base;
  element('market-name').textContent = market.name === market.base ? 'Binance Spot' : market.name;
  element('coin').textContent = market.base === 'BTC' ? '₿' : market.base.slice(0, 1);
  element<HTMLAnchorElement>('source').href = `https://www.binance.com/en/trade/${encodeURIComponent(market.base)}_USDT`;
  element('interval-label').textContent = label;
  chartElement.setAttribute('aria-label', `กราฟราคา ${market.base}/USDT ช่วง ${label} และปริมาณซื้อขาย`);
  for (const button of intervalGroup.querySelectorAll<HTMLButtonElement>('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.interval === interval));
  }
  extraInterval.value = quickIntervals.includes(interval) ? '' : interval;
  picker.select(market.symbol);
  drawings.setContext(market.symbol, interval, intervals[interval].seconds);
  updateSavedState();
  if (!desiredSymbol) updateChartLink();

  history.clear();
  visibleBars = [];
  liveBars = [];
  liveReceivedAt = 0;
  last = undefined;
  selectedTime = undefined;
  price.textContent = '—';
  change.textContent = '—';
  change.dataset.direction = 'flat';
  updated.textContent = '—';
  for (const field of Object.values(legend)) field.textContent = '—';
  reset.disabled = true;
  latestButton.disabled = true;
  empty.hidden = false;
  chartView.setData([]);
  volumeSeries.setData([]);
  indicators.setData([]);
  advanced.setInterval(intervals[interval].seconds);
  advanced.setData([]);
  comparison.reset();
  chart.timeScale().applyOptions({ timeVisible: intervals[interval].seconds < 86_400 });
  chartView.setMarket(market);
  feed.select(market.symbol, interval);
}

chart.subscribeCrosshairMove(({ time }) => {
  selectedTime = time;
  const candle = (time && history.get(time)) || last;
  if (candle) showCandle(candle);
});
chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
  if (range && range.from < 35 && history.size && !replay.active()) void feed.loadOlder();
});
volumeToggle.addEventListener('click', () => {
  const visible = volumeToggle.getAttribute('aria-pressed') !== 'true';
  volumeToggle.setAttribute('aria-pressed', String(visible));
  volumeSeries.applyOptions({ visible });
  priceSeries.priceScale().applyOptions({ scaleMargins: { top: 0.09, bottom: visible ? 0.25 : 0.09 } });
});
reset.addEventListener('click', showRecentRange);
latestButton.addEventListener('click', () => chart.timeScale().scrollToRealTime());
retry.addEventListener('click', () => feed.reconnect());
olderRetry.addEventListener('click', () => void feed.loadOlder(true));
window.addEventListener('online', () => feed.reconnect());
window.addEventListener('offline', () => feed.reconnect());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') feed.resume();
});
for (const interval of quickIntervals) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.interval = interval;
  button.textContent = interval;
  button.setAttribute('aria-label', intervals[interval].label);
  button.addEventListener('click', () => {
    if (interval === currentInterval) return;
    desiredSymbol = undefined;
    selectMarket(currentMarket, interval);
  });
  intervalGroup.append(button);
}
for (const period of Object.keys(intervals).filter(isInterval)) {
  if (!quickIntervals.includes(period)) extraInterval.add(new Option(intervals[period].label, period));
}
extraInterval.addEventListener('change', () => {
  if (!isInterval(extraInterval.value) || extraInterval.value === currentInterval) return;
  desiredSymbol = undefined;
  selectMarket(currentMarket, extraInterval.value);
  element<HTMLDialogElement>('chart-options-dialog').close();
});
element('range-tools').addEventListener('click', async (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>('[data-range]');
  if (!button || !visibleBars.length) return;
  const request = ++rangeRequest;
  const seconds = Number(button.dataset.range);
  const start = visibleBars.at(-1)!.time - seconds + intervals[currentInterval].seconds;
  if (seconds && !replay.active()) {
    for (let page = 0; page < 4 && visibleBars[0].time > start; page++) {
      const before = visibleBars.length;
      await feed.loadOlder();
      if (request !== rangeRequest || visibleBars.length <= before) break;
    }
  }
  if (request !== rangeRequest) return;
  const first = seconds ? visibleBars.findIndex(({ time }) => time >= start) : 0;
  const end = visibleBars.length - 1;
  chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, Math.min(first, end - 1)), to: end + 5 });
  rangeStatus.hidden = !seconds || visibleBars[0].time <= start;
  if (!rangeStatus.hidden) rangeStatus.textContent = 'แสดงเท่าที่มีข้อมูลโหลดไว้';
});
if (desiredSymbol === bitcoin.symbol) desiredSymbol = undefined;
chartView.restore();
advanced.restore();
selectMarket(bitcoin, currentInterval);
void picker.refresh();
void desk.sync();
