import {
  CandlestickSeries,
  CrosshairMode,
  HistogramSeries,
  TickMarkType,
  createChart,
  type Time,
} from 'lightweight-charts';
import { BinanceFeed, intervals, type Candle, type FeedStatus, type FeedView, type Interval } from './binance';
import { bindMarketPicker, direction, formatPrice, percent } from './market-picker';
import { coinLogoEvents, setMarketLogo, startCoinLogoRefresh } from './coin-logos';
import { bitcoin, hasBinanceBars, isFutures, type Market } from './markets';
import { assetLabel, futuresTradeUrl } from './futures-markets';
import { DeskState } from './state-store';
import { bindDrawingTools } from './drawing-tools';
import { bindIndicators } from './indicators';
import { bindAdvancedStudies } from './advanced-studies';
import { bindMvrvStudy } from './mvrv-study';
import { bindBtcCosts } from './btc-cost-study';
import { bindVolumeProfile } from './volume-profile-study';
import type { StudySetup } from './state-schema';
import { bindChartView } from './chart-view';
import { bindComparison } from './comparison';
import { bindPriceAlerts } from './price-alerts';
import { bindReplay } from './replay';
import { isInterval, quickIntervals } from './timeframes';
import { ForexFeed } from './forex-feed';
import { RatioFeed } from './ratio-feed';
import { isRatio, ratioDigits } from './ratio';
import { MarketCapFeed } from './market-cap-feed';
import { capMarket, isCap, marketCapChartsUrl, marketCapIntervals } from './market-cap';
import { ecbReferenceUrl, forexMarket, isForex, pairName } from './fx-markets';
import { bindPineChart } from './pine-chart';
import { chartAppearance, chartColors } from './chart-theme';
import { bindTheme } from './theme-preference';
import { bindReadoutToggle } from './readout-toggle';
import { bindStaticReadoutActions } from './readout-actions';
import { bindChartMenu, bindIntervalPicker } from './chart-controls';
import { bindStudyPresets } from './study-presets';
import { bindSecondChart } from './second-chart';
import { bindLayouts } from './layouts';
import { bindAccount } from './account';
import { enablePricePan } from './price-pan';
import { bindThaiStocks } from './thai-stocks';
import './style.css';

function element<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const zone = { timeZone: 'Asia/Bangkok', hourCycle: 'h23' } as const;
const fullDate = new Intl.DateTimeFormat('en-GB', { ...zone, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const dateOnly = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
const clock = new Intl.DateTimeFormat('en-GB', { ...zone, hour: '2-digit', minute: '2-digit' });
const clockSeconds = new Intl.DateTimeFormat('en-GB', { ...zone, hour: '2-digit', minute: '2-digit', second: '2-digit' });
const month = new Intl.DateTimeFormat('en-GB', { ...zone, month: 'short' });
const day = new Intl.DateTimeFormat('en-GB', { ...zone, day: 'numeric', month: 'short' });
const year = new Intl.DateTimeFormat('en-GB', { ...zone, year: 'numeric' });

const chartElement = element('chart');
bindTheme(element<HTMLButtonElement>('theme-toggle'), () => {
  chart.applyOptions(chartAppearance());
  second.applyTheme();
  mvrv.applyTheme();
});
bindReadoutToggle(document.querySelector<HTMLElement>('.study-readouts')!, element<HTMLButtonElement>('readout-toggle'));
bindStaticReadoutActions();
const appearance = chartAppearance();
const chart = createChart(chartElement, {
  ...appearance,
  autoSize: true,
  handleScroll: { vertTouchDrag: true },
  layout: {
    ...appearance.layout,
    fontFamily: 'Segoe UI, system-ui, sans-serif',
    attributionLogo: false,
  },
  rightPriceScale: {
    ...appearance.rightPriceScale,
    scaleMargins: { top: 0.09, bottom: 0.25 },
    minimumWidth: 75,
  },
  crosshair: {
    ...appearance.crosshair,
    mode: CrosshairMode.Normal,
  },
  timeScale: {
    ...appearance.timeScale,
    timeVisible: true,
    secondsVisible: false,
    rightOffset: 5,
    lockVisibleTimeRangeOnResize: true,
    tickMarkFormatter,
  },
  localization: { timeFormatter: (time: Time) => (
    document.body.dataset.marketPeriod === '1y' ? year
      : document.body.dataset.marketSource === 'ecb' ? dateOnly : fullDate
  ).format(asDate(time)) },
});

const priceSeries = chart.addSeries(CandlestickSeries, {
  upColor: chartColors.up,
  downColor: chartColors.down,
  wickUpColor: chartColors.up,
  wickDownColor: chartColors.down,
  borderVisible: false,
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
const allIntervals = Object.keys(intervals).filter(isInterval);
const forexIntervals: readonly Interval[] = ['1d', '1y'];
const initialParams = new URLSearchParams(location.search);
const initialInterval = initialParams.get('interval');
let desiredSymbol = initialParams.get('symbol')?.trim().toUpperCase();
let currentMarket = bitcoin;
let currentInterval: Interval = isInterval(initialInterval) ? initialInterval : '1h';
const chartShareStatus = element('chart-share-status');
let chartShareTimer: ReturnType<typeof setTimeout> | undefined;
element('copy-chart-link').addEventListener('click', async () => {
  clearTimeout(chartShareTimer);
  chartShareStatus.textContent = '';
  const origin = import.meta.env.MODE === 'vercel' && location.hostname.endsWith('.vercel.app')
    ? 'https://candle-wolf.vercel.app' : location.origin;
  const link = chartLink(new URL('/', origin)).href;
  try {
    await navigator.clipboard.writeText(link);
    chartShareStatus.textContent = 'คัดลอกแล้ว';
    chartShareTimer = setTimeout(() => { chartShareStatus.textContent = ''; }, 2500);
  } catch {
    const dialog = element<HTMLDialogElement>('chart-share-dialog');
    const input = element<HTMLInputElement>('chart-share-url');
    input.value = link;
    if (!dialog.open) dialog.showModal();
    input.focus();
    input.select();
  }
});
let lastCryptoInterval: Interval = forexMarket(desiredSymbol) ? '1h' : currentInterval;
let lastForexInterval: Interval = initialInterval === '1y' && forexMarket(desiredSymbol) ? '1y' : '1d';
const desk = new DeskState();
bindAccount(desk);
bindThaiStocks();
element('donate-open').addEventListener('click', () => element<HTMLDialogElement>('donate-dialog').showModal());
const drawings = bindDrawingTools(chart, priceSeries, chartElement, desk);
enablePricePan(chart, drawings.canPanPrice);
const indicators = bindIndicators(chart, (value) => formatPrice(value, currentMarket.digits));
const pine = bindPineChart(chart, (value) => formatPrice(value, currentMarket.digits));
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
const advanced = bindAdvancedStudies(chart, () => chartView.setData(visibleBars),
  (markers) => chartView.setMarkers(markers), (value) => formatPrice(value, currentMarket.digits));
const mvrv = bindMvrvStudy(chart);
const btcCosts = bindBtcCosts(chart);
const volumeProfile = bindVolumeProfile(chart, priceSeries,
  () => ({ market: currentMarket, interval: currentInterval, bars: visibleBars, replay: replay.active() }),
  (value) => formatPrice(value, currentMarket.digits));
const studySetup = {
  setup: (): StudySetup => ({
    ...advanced.setup(), mvrv: mvrv.enabled(), btcCosts: btcCosts.setup(), volumeProfile: volumeProfile.setup(),
  }),
  applySetup(value: StudySetup) {
    advanced.applySetup(value);
    mvrv.setEnabled(value.mvrv === true);
    btcCosts.apply(value.btcCosts);
    volumeProfile.apply(value.volumeProfile);
  },
};
const chartView = bindChartView(chart, priceSeries, (time) => advanced.barColor(time),
  () => ({ market: currentMarket, interval: currentInterval, candles: visibleBars }));
const alerts = bindPriceAlerts(desk, () => currentMarket);
const replay = bindReplay(chart, () => liveBars, {
  selection: drawings.setReplaySelection,
  lastIsOpen: () => !isForex(currentMarket),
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
  legend.time.textContent = (currentInterval === '1y' ? year : isForex(currentMarket) ? dateOnly : fullDate).format(asDate(candle.time));
  legend.open.textContent = formatPrice(candle.open, currentMarket.digits);
  legend.high.textContent = formatPrice(candle.high, currentMarket.digits);
  legend.low.textContent = formatPrice(candle.low, currentMarket.digits);
  legend.close.textContent = formatPrice(candle.close, currentMarket.digits);
  legend.volume.textContent = volume.format(candle.volume);
}

function showQuote(candle: Candle, receivedAt?: number) {
  last = candle;
  price.textContent = formatPrice(candle.close, currentMarket.digits);
  const forex = isForex(currentMarket);
  const previous = forex ? visibleBars.at(-2)?.close : candle.open;
  const relativeChange = previous ? (candle.close - previous) / previous : undefined;
  change.textContent = relativeChange === undefined ? '—' : percent.format(relativeChange);
  change.dataset.direction = relativeChange === undefined ? 'flat' : direction(relativeChange);
  updated.textContent = forex ? (currentInterval === '1y' ? year : dateOnly).format(asDate(candle.time))
    : receivedAt === undefined ? 'ข้อมูล ณ แท่งที่เล่นถึง' : `อัปเดต ${clockSeconds.format(receivedAt)}`;
  showCandle((selectedTime && history.get(selectedTime)) || candle);
}

function volumePoint(candle: Candle) {
  return {
    time: candle.time,
    value: candle.volume,
    color: candle.close >= candle.open ? chartColors.upVolume : chartColors.downVolume,
  };
}

function resetPriceScale() {
  chart.priceScale('right').applyOptions({ autoScale: true });
}

function showRecentRange() {
  rangeStatus.hidden = true;
  const end = history.size - 1;
  if (end < 1) return;
  const visibleBars = Math.min(90, Math.max(26, Math.floor(chartElement.clientWidth / 12)));
  chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, end - visibleBars + 1), to: end + 5 });
  resetPriceScale();
}

const statuses: Record<FeedStatus, string> = {
  loading: 'กำลังโหลดข้อมูล',
  polling: 'อัปเดตเป็นช่วง',
  live: 'ราคาสด',
  reference: 'ECB · รายวัน',
  reconnecting: 'กำลังเชื่อมต่อใหม่',
  offline: 'ออฟไลน์',
  error: 'โหลดข้อมูลตลาดไม่ได้',
};

function paintConnection() {
  const playing = replay.active();
  second.setReplay(playing);
  const label = playing ? 'replay' : liveStatus;
  if (connection.dataset.status !== label) {
    connection.dataset.status = label;
    statusLabel.textContent = playing ? 'เล่นย้อนหลัง'
      : liveStatus === 'reference' && currentInterval === '1y' ? 'ECB · สิ้นปี' : statuses[liveStatus];
  }
  retry.hidden = playing || !['offline', 'error', 'reconnecting'].includes(liveStatus);
}

function paintHistory(candles: readonly Candle[], resetView = false) {
  const oldest = history.keys().next().value;
  const viewport = chart.timeScale().getVisibleLogicalRange();
  const offset = oldest === undefined ? -1 : candles.findIndex(({ time }) => time === oldest);
  visibleBars = [...candles];
  history = new Map(candles.map((candle) => [candle.time, candle]));
  advanced.setData(visibleBars, replay.active());
  chartView.setData(visibleBars);
  mvrv.setData(visibleBars);
  btcCosts.setData(visibleBars);
  volumeSeries.setData(hasBinanceBars(currentMarket) ? candles.map(volumePoint) : []);
  drawings.setBars(visibleBars);
  drawings.setCutoff(replay.active() ? visibleBars.at(-1)?.time : undefined);
  indicators.setData(visibleBars);
  pine.setData(visibleBars, isForex(currentMarket));
  comparison.update();
  if (resetView || offset === -1) showRecentRange();
  else if (offset > 0 && viewport) {
    chart.timeScale().setVisibleLogicalRange({ from: viewport.from + offset, to: viewport.to + offset });
  }
  empty.hidden = candles.length > 0;
  reset.disabled = latestButton.disabled = !candles.length;
  volumeProfile.refresh();
}

function appendVisible(candle: Candle) {
  history.set(candle.time, candle);
  if (visibleBars.at(-1)?.time === candle.time) visibleBars[visibleBars.length - 1] = candle;
  else visibleBars.push(candle);
  advanced.update(candle, replay.active());
  chartView.update(candle);
  mvrv.update(candle, visibleBars);
  btcCosts.update(candle, visibleBars);
  volumeProfile.refresh();
  if (hasBinanceBars(currentMarket)) volumeSeries.update(volumePoint(candle));
  indicators.update(candle);
  pine.setData(visibleBars, isForex(currentMarket));
  if (replay.active()) drawings.setCutoff(candle.time);
  else comparison.update();
}

const feedView: FeedView = {
  status(status) {
    liveStatus = status;
    paintConnection();
    if (!last) {
      empty.textContent = status === 'error' || status === 'offline'
        ? 'ยังโหลดกราฟไม่ได้ ลองตรวจการเชื่อมต่อแล้วกดเชื่อมต่อใหม่'
        : isForex(currentMarket) ? 'กำลังโหลดอัตราอ้างอิงจาก ECB…'
          : isCap(currentMarket) ? 'กำลังโหลดมูลค่าตลาดที่ Candle Wolf เก็บจาก CoinGecko…' : 'กำลังโหลดแท่งเทียนจาก Binance…';
    }
  },
  history(candles, receivedAt) {
    liveBars = candles;
    if (receivedAt !== undefined) {
      liveReceivedAt = receivedAt;
      if (!currentMarket.source) alerts.update(currentMarket.symbol, candles.at(-1)!.close);
    }
    if (isRatio(currentMarket) && candles.length) fitRatioPrecision(candles.at(-1)!.close);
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
    if (!currentMarket.source) alerts.update(currentMarket.symbol, candle.close, true);
    if (replay.active()) return;
    appendVisible(candle);
    showQuote(candle, receivedAt);
  },
};
const cryptoFeed = new BinanceFeed(feedView);
const forexFeed = new ForexFeed(feedView);
const ratioFeed = new RatioFeed(feedView);
const marketCapFeed = new MarketCapFeed(feedView);
const activeFeed = () => isForex(currentMarket) ? forexFeed : isRatio(currentMarket) ? ratioFeed
  : isCap(currentMarket) ? marketCapFeed : cryptoFeed;

/** Ratios span many decades, so the price scale follows the latest value. */
function fitRatioPrecision(value: number) {
  const digits = ratioDigits(value);
  if (digits === currentMarket.digits) return;
  currentMarket.digits = digits;
  currentMarket.tick = 10 ** -digits;
  chartView.setMarket(currentMarket);
}

const picker = bindMarketPicker(desk, (market) => {
  desiredSymbol = undefined;
  if (market.symbol !== currentMarket.symbol) {
    selectMarket(market, isForex(market) ? lastForexInterval
      : isForex(currentMarket) || isCap(currentMarket) ? lastCryptoInterval : currentInterval);
  }
}, (directory) => {
  if (!desiredSymbol) return;
  const market = directory.get(desiredSymbol) ?? picker.resolve(desiredSymbol) ?? bitcoin;
  desiredSymbol = undefined;
  if (market.symbol !== currentMarket.symbol) selectMarket(market, currentInterval);
  else updateChartLink();
});
const comparison = bindComparison(chart, picker, () => ({
  market: currentMarket, interval: currentInterval, visible: visibleBars, replay: replay.active(),
}));
const second = bindSecondChart({ primary: () => currentMarket, find: picker.find });
const findLayoutMarket = (symbol: string) => symbol === bitcoin.symbol ? bitcoin : forexMarket(symbol) ?? picker.resolve(symbol);
bindLayouts(desk, {
  current: () => ({
    symbol: currentMarket.symbol, interval: currentInterval, chart: chartView.preferences(),
    studies: studySetup.setup(), volume: volumeToggle.getAttribute('aria-pressed') === 'true', second: second.snapshot(),
  }),
  apply(layout) {
    const market = findLayoutMarket(layout.symbol);
    const secondary = layout.second && findLayoutMarket(layout.second.symbol);
    if (!market || (layout.second && (!secondary || !hasBinanceBars(secondary)))) return false;
    desiredSymbol = undefined;
    if (currentMarket.symbol !== market.symbol || currentInterval !== layout.interval) selectMarket(market, layout.interval);
    else if (replay.active()) replay.exit();
    chartView.applyPreferences(layout.chart);
    studySetup.applySetup(layout.studies);
    volumeToggle.setAttribute('aria-pressed', String(layout.volume));
    updateVolumeView();
    second.set(layout.second && secondary ? { market: secondary, interval: layout.second.interval } : undefined);
    return true;
  },
});

function chartLink(url: URL) {
  url.searchParams.set('symbol', currentMarket.symbol);
  url.searchParams.set('interval', currentInterval);
  return url;
}

function updateChartLink() {
  window.history.replaceState(null, '', chartLink(new URL(location.href)));
}

function intervalsFor(market: Market) {
  return isForex(market) ? forexIntervals : isCap(market) ? marketCapIntervals : allIntervals;
}

function availableIntervals() {
  return intervalsFor(currentMarket);
}

function changeInterval(interval: Interval) {
  if (currentInterval === interval || !availableIntervals().includes(interval)) return;
  desiredSymbol = undefined;
  selectMarket(currentMarket, interval);
}

function selectMarket(market: Market, interval: Interval) {
  replay.exit(false);
  rangeRequest++;
  rangeStatus.hidden = true;
  const forex = isForex(market);
  const ratio = isRatio(market);
  const cap = isCap(market);
  const futures = isFutures(market);
  const allowed = intervalsFor(market);
  if (!allowed.includes(interval)) interval = allowed.includes('1d') ? '1d' : allowed[0];
  currentMarket = market;
  currentInterval = interval;
  if (forex) lastForexInterval = interval;
  else if (!cap) lastCryptoInterval = interval;
  const label = intervals[interval].label;
  const pair = pairName(market);
  document.body.dataset.marketSource = market.source ?? 'binance';
  document.body.dataset.marketPeriod = interval;
  document.title = `Candle Wolf · ${pair}`;
  element('market-base').textContent = market.base;
  element('market-quote').textContent = market.quote ?? 'USDT';
  element('market-currency').textContent = cap ? 'พันล้าน USD' : market.quote ?? 'USDT';
  element('market-name').textContent = ratio ? `อัตราส่วน ${market.name}` : cap ? `${market.name} · CoinGecko`
    : futures ? `${market.name === market.base ? '' : `${market.name} · `}${assetLabel(market)} · Perp`
    : market.name === market.base ? 'Binance Spot' : market.name;
  setMarketLogo(element('coin'), market, true);
  element<HTMLAnchorElement>('source').href = forex ? ecbReferenceUrl : `https://www.binance.com/en/trade/${encodeURIComponent(market.base)}_USDT`;
  if (cap) element<HTMLAnchorElement>('source').href = marketCapChartsUrl;
  const lead = ratio ? market.legs[0] : market;
  if (isFutures(lead)) element<HTMLAnchorElement>('source').href = `${futuresTradeUrl}${encodeURIComponent(lead.symbol.replace('.P', ''))}`;
  const futuresRatio = ratio && market.legs.some(isFutures);
  element('source-name').textContent = forex ? 'ECB' : ratio ? (futuresRatio ? 'Binance · คำนวณ' : 'Binance Spot · คำนวณ') : cap ? 'CoinGecko'
    : futures ? 'Binance Futures' : 'Binance Spot';
  element('quote-caption').textContent = forex ? (interval === '1y' ? 'อัตราอ้างอิงสิ้นปี ECB' : 'อัตราอ้างอิง ECB')
    : ratio ? 'อัตราส่วนล่าสุด' : cap ? 'มูลค่าตลาดล่าสุด' : futures ? 'ราคาสัญญา Perp ล่าสุด' : 'ราคาล่าสุด';
  element('change-caption').textContent = forex ? (interval === '1y' ? 'เทียบสิ้นปีก่อน (%)' : 'เทียบวันทำการก่อนหน้า (%)') : 'การเปลี่ยนแปลงในแท่ง';
  element('interval-label').textContent = label;
  element('interval-label').hidden = forex;
  element('chart-clock').textContent = forex ? (interval === '1y' ? 'ข้อมูลสิ้นปี ECB' : 'วันที่อ้างอิง ECB') : 'เวลาไทย UTC+7';
  element('legend-date-label').textContent = interval === '1y' ? 'ปี' : forex ? 'วันที่' : 'เวลา';
  element('legend-close-label').textContent = forex ? 'อัตราอ้างอิง' : 'C';
  for (const [id, label] of [['legend-high-label', 'H'], ['legend-low-label', 'L']]) {
    const term = element(id);
    term.textContent = ratio ? `${label}~` : label;
    term.title = ratio ? 'ประมาณจาก high/low ของแต่ละขา ไม่ใช่สูงสุดต่ำสุดจริงของอัตราส่วน' : '';
  }
  chartElement.setAttribute('aria-label', forex ? `กราฟอัตราอ้างอิง ${pair} ของ ECB ช่วง ${label}`
    : ratio ? `กราฟอัตราส่วน ${market.name} ช่วง ${label} สูงต่ำเป็นค่าประมาณ`
    : cap ? `กราฟ${market.name} หน่วยพันล้าน USD ช่วง ${label} จากค่าที่ Candle Wolf เก็บจาก CoinGecko`
    : futures ? `กราฟสัญญา Perp ${market.base} บน Binance Futures ช่วง ${label} และปริมาณซื้อขาย`
    : `กราฟราคา ${pair} ช่วง ${label} และปริมาณซื้อขาย`);
  change.setAttribute('aria-label', forex ? 'เปลี่ยนแปลงจากอัตราอ้างอิงวันทำการก่อน' : 'เปลี่ยนแปลงจากราคาเปิดของแท่งล่าสุด');
  for (const field of document.querySelectorAll<HTMLElement>('[data-ohlcv]')) field.hidden = forex || (!hasBinanceBars(market) && field.hasAttribute('data-volume'));
  element<HTMLButtonElement>('alerts-open').disabled = Boolean(market.source);
  element<HTMLButtonElement>('compare-open').disabled = !hasBinanceBars(market);
  volumeToggle.hidden = !hasBinanceBars(market);
  updateVolumeView();
  for (const button of intervalGroup.querySelectorAll<HTMLButtonElement>('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.interval === interval));
    button.disabled = !allowed.includes(button.dataset.interval as Interval);
  }
  extraInterval.disabled = forex;
  for (const option of extraInterval.options) option.disabled = Boolean(option.value) && !allowed.includes(option.value as Interval);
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
  pine.setData([], forex);
  advanced.setInterval(intervals[interval].seconds, forex);
  advanced.setData([]);
  mvrv.setMarket(market.symbol, interval);
  btcCosts.setMarket(market.symbol, interval);
  volumeProfile.setMarket(market);
  comparison.reset();
  chart.timeScale().applyOptions({ timeVisible: intervals[interval].seconds < 86_400 });
  chartView.setMarket(market);
  for (const feed of [cryptoFeed, forexFeed, ratioFeed, marketCapFeed]) if (feed !== activeFeed()) feed.stop();
  activeFeed().select(market.symbol, interval);
}

chart.subscribeCrosshairMove(({ time }) => {
  selectedTime = time;
  const candle = (time && history.get(time)) || last;
  if (candle) showCandle(candle);
});
chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
  if (range && range.from < 35 && history.size && !replay.active()) void activeFeed().loadOlder();
});
function updateVolumeView() {
  const visible = hasBinanceBars(currentMarket) && volumeToggle.getAttribute('aria-pressed') === 'true';
  volumeSeries.applyOptions({ visible });
  priceSeries.priceScale().applyOptions({ scaleMargins: { top: 0.09, bottom: visible ? 0.25 : 0.09 } });
}
volumeToggle.addEventListener('click', () => {
  const visible = volumeToggle.getAttribute('aria-pressed') !== 'true';
  volumeToggle.setAttribute('aria-pressed', String(visible));
  updateVolumeView();
});
reset.addEventListener('click', showRecentRange);
latestButton.addEventListener('click', () => chart.timeScale().scrollToRealTime());
retry.addEventListener('click', () => activeFeed().reconnect());
olderRetry.addEventListener('click', () => void activeFeed().loadOlder(true));
window.addEventListener('online', () => activeFeed().reconnect());
window.addEventListener('offline', () => activeFeed().reconnect());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') activeFeed().resume();
});
bindChartMenu(chartElement, chart.timeScale(), { hasBars: () => visibleBars.length > 0, resetPriceScale });
bindIntervalPicker(chartElement, () => ({ interval: currentInterval, available: availableIntervals() }), changeInterval);
for (const interval of quickIntervals) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.interval = interval;
  button.textContent = interval;
  button.setAttribute('aria-label', intervals[interval].label);
  button.addEventListener('click', () => changeInterval(interval));
  intervalGroup.append(button);
}
for (const period of allIntervals) {
  if (!quickIntervals.includes(period)) extraInterval.add(new Option(intervals[period].label, period));
}
extraInterval.addEventListener('change', () => {
  if (!isInterval(extraInterval.value) || extraInterval.value === currentInterval) return;
  changeInterval(extraInterval.value);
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
      await activeFeed().loadOlder();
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
const initialForex = forexMarket(desiredSymbol);
const initialFixed = initialForex ?? (capMarket(desiredSymbol)?.symbol === desiredSymbol ? capMarket(desiredSymbol) : undefined);
if (desiredSymbol === bitcoin.symbol || initialFixed) desiredSymbol = undefined;
chartView.restore();
advanced.restore();
bindStudyPresets(desk, studySetup);
selectMarket(initialFixed ?? bitcoin, initialForex ? lastForexInterval : currentInterval);
coinLogoEvents.addEventListener('change', () => setMarketLogo(element('coin'), currentMarket, true));
startCoinLogoRefresh();
void picker.refresh();
void desk.sync();
