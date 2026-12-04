import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  TickMarkType,
  createChart,
  type Time,
} from 'lightweight-charts';
import { BinanceFeed, type Candle, type FeedStatus } from './binance';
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

const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const volume = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const percentage = new Intl.NumberFormat('en-US', {
  style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero',
});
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
let last: Candle | undefined;
let selectedTime: Time | undefined;

function showCandle(candle: Candle) {
  legend.time.textContent = fullDate.format(asDate(candle.time));
  legend.open.textContent = amount.format(candle.open);
  legend.high.textContent = amount.format(candle.high);
  legend.low.textContent = amount.format(candle.low);
  legend.close.textContent = amount.format(candle.close);
  legend.volume.textContent = volume.format(candle.volume);
}

function showQuote(candle: Candle, receivedAt: number) {
  last = candle;
  price.textContent = amount.format(candle.close);
  const relativeChange = (candle.close - candle.open) / candle.open;
  change.textContent = percentage.format(relativeChange);
  change.dataset.direction = relativeChange === 0 ? 'flat' : relativeChange > 0 ? 'up' : 'down';
  updated.textContent = `อัปเดต ${clockSeconds.format(receivedAt)}`;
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

const feed = new BinanceFeed({
  status(status) {
    if (connection.dataset.status !== status) {
      connection.dataset.status = status;
      statusLabel.textContent = statuses[status];
    }
    retry.hidden = status !== 'offline' && status !== 'error' && status !== 'reconnecting';
    if (!last) {
      empty.textContent = status === 'error' || status === 'offline'
        ? 'ยังโหลดแท่งเทียนไม่ได้ ลองตรวจการเชื่อมต่อแล้วกดเชื่อมต่อใหม่'
        : 'กำลังโหลดแท่งเทียนจาก Binance…';
    }
  },
  history(candles, receivedAt) {
    history = new Map(candles.map((candle) => [candle.time, candle]));
    priceSeries.setData(candles);
    volumeSeries.setData(candles.map(volumePoint));
    if (!last) showRecentRange();
    empty.hidden = true;
    reset.disabled = false;
    latestButton.disabled = false;
    showQuote(candles.at(-1)!, receivedAt);
  },
  candle(candle, receivedAt) {
    history.set(candle.time, candle);
    priceSeries.update(candle);
    volumeSeries.update(volumePoint(candle));
    showQuote(candle, receivedAt);
  },
});

chart.subscribeCrosshairMove(({ time }) => {
  selectedTime = time;
  const candle = (time && history.get(time)) || last;
  if (candle) showCandle(candle);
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
window.addEventListener('online', () => feed.reconnect());
window.addEventListener('offline', () => feed.reconnect());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') feed.resume();
});
feed.reconnect();
