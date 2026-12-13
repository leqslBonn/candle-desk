import { uiText } from './language';
import { AreaSeries, BarSeries, ColorType, LineSeries, PriceScaleMode, createSeriesMarkers, type AutoscaleInfo, type IChartApi, type ISeriesApi, type SeriesMarker, type Time } from 'lightweight-charts';
import type { Candle } from './binance';
import type { Market } from './markets';
import { isForex, pairName } from './fx-markets';
import { chartColors } from './chart-theme';
import type { ChartPreferences } from './state-schema';

type Style = ChartPreferences['style'];
const modes = { normal: PriceScaleMode.Normal, log: PriceScaleMode.Logarithmic, percent: PriceScaleMode.Percentage };
type Scale = keyof typeof modes;
const storageKey = 'candle-desk.chart-view.v1';
const { up: rise, down: fall } = chartColors;

export function bindChartView(chart: IChartApi, primary: ISeriesApi<'Candlestick'>,
  color: (time: Candle['time']) => string | undefined,
  current: () => { market: Market; candles: readonly Candle[]; interval: string }) {
  const dialog = document.querySelector<HTMLDialogElement>('#chart-options-dialog')!;
  const typeMenu = document.querySelector<HTMLSelectElement>('#chart-type')!;
  const scaleMenu = document.querySelector<HTMLSelectElement>('#chart-scale')!;
  const grid = document.querySelector<HTMLInputElement>('#chart-grid')!;
  const inverted = document.querySelector<HTMLInputElement>('#chart-invert')!;
  let style: Style = 'candles';
  let cryptoStyle: Style = 'candles';
  let alternate: ISeriesApi<'Bar'> | ISeriesApi<'Line'> | ISeriesApi<'Area'> | undefined;
  let markers: SeriesMarker<Time>[] = [];
  let markerLayer = createSeriesMarkers(primary, markers, { autoScale: false, zOrder: 'top' });

  function applyScale() {
    chart.priceScale('right', 0).applyOptions({
      mode: modes[scaleMenu.value as Scale] ?? PriceScaleMode.Normal, invertScale: inverted.checked,
    });
    chart.applyOptions({ grid: { vertLines: { visible: grid.checked }, horzLines: { visible: grid.checked } } });
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(preferences()));
    } catch { /* Device-local preferences may be unavailable. */ }
  }

  function preferences(): ChartPreferences {
    return { style: cryptoStyle, scale: scaleMenu.value as Scale, grid: grid.checked, inverted: inverted.checked };
  }

  // Heikin Ashi bars, rebuilt from the real candles. Studies, alerts and drawings keep using real prices.
  let heikinBars: Candle[] = [];
  function heikin(candle: Candle, previous?: Candle): Candle {
    const close = (candle.open + candle.high + candle.low + candle.close) / 4;
    const open = previous ? (previous.open + previous.close) / 2 : (candle.open + candle.close) / 2;
    return { ...candle, open, close, high: Math.max(candle.high, open, close), low: Math.min(candle.low, open, close) };
  }
  function candlePoint(candle: Candle) {
    const zone = style === 'candles' || style === 'heikin' ? color(candle.time) : undefined;
    return zone ? { ...candle, color: zone, wickColor: zone } : candle;
  }
  function barPoint(candle: Candle) {
    return { ...candle, color: color(candle.time) };
  }
  function linePoint(candle: Candle) {
    return { time: candle.time, value: candle.close };
  }
  function setData(candles: readonly Candle[]) {
    heikinBars = [];
    if (style === 'heikin') for (const candle of candles) heikinBars.push(heikin(candle, heikinBars.at(-1)));
    primary.setData((style === 'heikin' ? heikinBars : candles).map(candlePoint));
    if (alternate?.seriesType() === 'Bar') (alternate as ISeriesApi<'Bar'>).setData(candles.map(barPoint));
    else (alternate as ISeriesApi<'Line' | 'Area'> | undefined)?.setData(candles.map(linePoint));
  }
  function setPriceFormat(market: Market) {
    const priceFormat = { type: 'price' as const, precision: market.digits, minMove: market.tick };
    primary.applyOptions({ priceFormat });
    alternate?.applyOptions({ priceFormat });
  }
  function update(candle: Candle) {
    if (style === 'heikin') {
      // Each Heikin Ashi open depends on the bar before, so a live update recomputes from the previous bar.
      const same = heikinBars.at(-1)?.time === candle.time;
      const bar = heikin(candle, heikinBars.at(same ? -2 : -1));
      if (same) heikinBars[heikinBars.length - 1] = bar;
      else heikinBars.push(bar);
      primary.update(candlePoint(bar));
    } else primary.update(candlePoint(candle));
    if (alternate?.seriesType() === 'Bar') (alternate as ISeriesApi<'Bar'>).update(barPoint(candle));
    else (alternate as ISeriesApi<'Line' | 'Area'> | undefined)?.update(linePoint(candle));
  }
  function setStyle(next: Style) {
    markerLayer.detach();
    if (alternate) chart.removeSeries(alternate);
    alternate = undefined;
    style = next;
    const candles = style === 'candles' || style === 'heikin';
    const showRise = candles ? rise : 'transparent';
    const showFall = candles ? fall : 'transparent';
    primary.applyOptions({
      upColor: showRise, downColor: showFall, wickUpColor: showRise, wickDownColor: showFall,
      lastValueVisible: candles, priceLineVisible: candles,
      autoscaleInfoProvider: candles ? (original: () => AutoscaleInfo | null) => original() : () => null,
    });
    if (style === 'bars') alternate = chart.addSeries(BarSeries, { upColor: rise, downColor: fall });
    if (style === 'line') alternate = chart.addSeries(LineSeries, { color: chartColors.gold, lineWidth: 2 });
    if (style === 'area') alternate = chart.addSeries(AreaSeries, {
      lineColor: chartColors.blue, topColor: `${chartColors.blue}66`, bottomColor: `${chartColors.blue}00`, lineWidth: 2,
    });
    const state = current();
    setPriceFormat(state.market);
    setData(state.candles);
    markerLayer = createSeriesMarkers(alternate ?? primary, markers, { autoScale: false, zOrder: 'top' });
  }
  function setMarket(market: Market) {
    const forex = isForex(market);
    typeMenu.disabled = forex;
    typeMenu.value = forex ? 'line' : cryptoStyle;
    if (typeMenu.value !== style) setStyle(typeMenu.value as Style);
    else setPriceFormat(market);
    document.getElementById('export-csv')!.textContent = forex ? uiText('ดาวน์โหลดอัตราอ้างอิง CSV', "Download reference rates CSV") : uiText('ดาวน์โหลด OHLCV CSV', "Download OHLCV CSV");
  }
  function download(blob: Blob, suffix: string) {
    const state = current();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `CandleWolf-${state.market.symbol}-${state.interval}.${suffix}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2_000);
  }
  typeMenu.addEventListener('change', () => {
    cryptoStyle = typeMenu.value as Style;
    setStyle(cryptoStyle);
    save();
  });
  for (const input of [scaleMenu, grid, inverted]) input.addEventListener('change', () => { applyScale(); save(); });
  document.getElementById('chart-options')!.addEventListener('click', () => dialog.showModal());
  document.getElementById('export-image')!.addEventListener('click', () => {
    const { market, interval } = current();
    const screenshot = chart.takeScreenshot(true);
    // A footer names the app, pair, timeframe and address, so a shared image says where it came from.
    const scale = screenshot.width / Math.max(1, chart.chartElement().clientWidth);
    const footer = Math.round(34 * scale);
    const canvas = document.createElement('canvas');
    canvas.width = screenshot.width;
    canvas.height = screenshot.height + footer;
    const context = canvas.getContext('2d');
    if (!context) return;
    const layout = chart.options().layout;
    context.fillStyle = layout.background.type === ColorType.Solid ? layout.background.color : layout.background.bottomColor;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(screenshot, 0, 0);
    context.fillStyle = layout.textColor;
    context.globalAlpha = 0.18;
    context.fillRect(0, screenshot.height, canvas.width, Math.max(1, Math.round(scale)));
    context.globalAlpha = 1;
    const base = screenshot.height + footer / 2;
    const finish = (icon?: HTMLImageElement) => {
      let x = Math.round(10 * scale);
      if (icon) {
        const size = Math.round(20 * scale);
        context.drawImage(icon, x, base - size / 2, size, size);
        x += size + Math.round(7 * scale);
      }
      context.textBaseline = 'middle';
      context.font = `600 ${Math.round(13 * scale)}px system-ui, sans-serif`;
      context.fillText('Candle Wolf', x, base);
      x += context.measureText('Candle Wolf').width + Math.round(10 * scale);
      context.font = `${Math.round(12 * scale)}px system-ui, sans-serif`;
      const frequency = interval === '1y' ? 'annual year-end' : 'daily';
      const detail = isForex(market)
        ? `${pairName(market)} · ECB ${frequency} reference rates${scaleMenu.value === 'percent' ? ' · % scale' : ''}`
        : `${pairName(market)} · ${interval.toUpperCase()} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
      context.fillText(detail, x, base);
      context.textAlign = 'right';
      context.fillText(location.host, canvas.width - Math.round(10 * scale), base);
      canvas.toBlob((blob) => { if (blob) download(blob, 'png'); }, 'image/png');
    };
    const icon = new Image();
    icon.onload = () => finish(icon);
    icon.onerror = () => finish();
    icon.src = '/wolf-icon-64.png';
  });
  document.getElementById('export-csv')!.addEventListener('click', () => {
    const { candles, market, interval } = current();
    const forex = isForex(market);
    const data = candles.map(({ time, open, high, low, close, volume }) => forex
      ? [new Date(time * 1_000).toISOString().slice(0, interval === '1y' ? 4 : 10), pairName(market), close, 'ECB'].join(',')
      : [new Date(time * 1_000).toISOString(), open, high, low, close, volume].join(','));
    const header = forex ? `${interval === '1y' ? 'year' : 'date'},pair,reference_rate,source\n`
      : 'time_utc,open,high,low,close,volume\n';
    download(new Blob([header, data.join('\n')], { type: 'text/csv;charset=utf-8' }), 'csv');
  });
  return {
    restore() {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
        if (saved && ['candles', 'heikin', 'bars', 'line', 'area'].includes(saved.style)) cryptoStyle = saved.style;
        if (saved && Object.hasOwn(modes, saved.scale)) scaleMenu.value = saved.scale;
        if (typeof saved?.grid === 'boolean') grid.checked = saved.grid;
        if (typeof saved?.inverted === 'boolean') inverted.checked = saved.inverted;
      } catch { /* Use the defaults. */ }
      applyScale();
      setMarket(current().market);
    },
    setData, setMarket, update,
    /** The bar the price axis shows: the Heikin Ashi bar in that style, otherwise the real candle. */
    displayedBar(real?: Candle) { return style === 'heikin' ? heikinBars.at(-1) ?? real : real; },
    preferences,
    applyPreferences(value: ChartPreferences) {
      cryptoStyle = value.style;
      scaleMenu.value = value.scale;
      grid.checked = value.grid;
      inverted.checked = value.inverted;
      applyScale();
      setMarket(current().market);
      save();
    },
    setMarkers(next: SeriesMarker<Time>[]) {
      markers = next;
      markerLayer.setMarkers(markers);
    },
  };
}
