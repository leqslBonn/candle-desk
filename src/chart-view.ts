import { AreaSeries, BarSeries, LineSeries, PriceScaleMode, type AutoscaleInfo, type IChartApi, type ISeriesApi } from 'lightweight-charts';
import type { Candle } from './binance';
import type { Market } from './markets';

type Style = 'candles' | 'bars' | 'line' | 'area';
const modes = { normal: PriceScaleMode.Normal, log: PriceScaleMode.Logarithmic, percent: PriceScaleMode.Percentage };
type Scale = keyof typeof modes;
const storageKey = 'candle-desk.chart-view.v1';
const rise = '#61d1b0';
const fall = '#f29993';

export function bindChartView(chart: IChartApi, primary: ISeriesApi<'Candlestick'>,
  color: (time: Candle['time']) => string | undefined,
  current: () => { market: Market; candles: readonly Candle[]; interval: string }) {
  const dialog = document.querySelector<HTMLDialogElement>('#chart-options-dialog')!;
  const typeMenu = document.querySelector<HTMLSelectElement>('#chart-type')!;
  const scaleMenu = document.querySelector<HTMLSelectElement>('#chart-scale')!;
  const grid = document.querySelector<HTMLInputElement>('#chart-grid')!;
  const inverted = document.querySelector<HTMLInputElement>('#chart-invert')!;
  let style: Style = 'candles';
  let alternate: ISeriesApi<'Bar'> | ISeriesApi<'Line'> | ISeriesApi<'Area'> | undefined;

  function applyScale() {
    chart.priceScale('right').applyOptions({
      mode: modes[scaleMenu.value as Scale] ?? PriceScaleMode.Normal, invertScale: inverted.checked,
    });
    chart.applyOptions({ grid: { vertLines: { visible: grid.checked }, horzLines: { visible: grid.checked } } });
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        style, scale: scaleMenu.value, grid: grid.checked, inverted: inverted.checked,
      }));
    } catch { /* Device-local preferences may be unavailable. */ }
  }

  function candlePoint(candle: Candle) {
    const zone = style === 'candles' ? color(candle.time) : undefined;
    return zone ? { ...candle, color: zone, wickColor: zone } : candle;
  }
  function barPoint(candle: Candle) {
    return { ...candle, color: color(candle.time) };
  }
  function linePoint(candle: Candle) {
    return { time: candle.time, value: candle.close };
  }
  function setData(candles: readonly Candle[]) {
    primary.setData(candles.map(candlePoint));
    if (alternate?.seriesType() === 'Bar') (alternate as ISeriesApi<'Bar'>).setData(candles.map(barPoint));
    else (alternate as ISeriesApi<'Line' | 'Area'> | undefined)?.setData(candles.map(linePoint));
  }
  function setMarket(market: Market) {
    const priceFormat = { type: 'price' as const, precision: market.digits, minMove: market.tick };
    primary.applyOptions({ priceFormat });
    alternate?.applyOptions({ priceFormat });
  }
  function update(candle: Candle) {
    primary.update(candlePoint(candle));
    if (alternate?.seriesType() === 'Bar') (alternate as ISeriesApi<'Bar'>).update(barPoint(candle));
    else (alternate as ISeriesApi<'Line' | 'Area'> | undefined)?.update(linePoint(candle));
  }
  function setStyle(next: Style) {
    if (alternate) chart.removeSeries(alternate);
    alternate = undefined;
    style = next;
    const candles = style === 'candles';
    const showRise = candles ? rise : 'transparent';
    const showFall = candles ? fall : 'transparent';
    primary.applyOptions({
      upColor: showRise, downColor: showFall, wickUpColor: showRise, wickDownColor: showFall,
      lastValueVisible: candles, priceLineVisible: candles,
      autoscaleInfoProvider: candles ? (original: () => AutoscaleInfo | null) => original() : () => null,
    });
    if (style === 'bars') alternate = chart.addSeries(BarSeries, { upColor: rise, downColor: fall });
    if (style === 'line') alternate = chart.addSeries(LineSeries, { color: '#e5bf70', lineWidth: 2 });
    if (style === 'area') alternate = chart.addSeries(AreaSeries, {
      lineColor: '#79bdff', topColor: '#79bdff66', bottomColor: '#79bdff00', lineWidth: 2,
    });
    const state = current();
    setMarket(state.market);
    setData(state.candles);
    save();
  }
  function download(blob: Blob, suffix: string) {
    const state = current();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `CandleDesk-${state.market.symbol}-${state.interval}.${suffix}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2_000);
  }
  typeMenu.addEventListener('change', () => setStyle(typeMenu.value as Style));
  for (const input of [scaleMenu, grid, inverted]) input.addEventListener('change', () => { applyScale(); save(); });
  document.getElementById('chart-options')!.addEventListener('click', () => dialog.showModal());
  document.getElementById('export-image')!.addEventListener('click', () => {
    chart.takeScreenshot(true).toBlob((blob) => { if (blob) download(blob, 'png'); }, 'image/png');
  });
  document.getElementById('export-csv')!.addEventListener('click', () => {
    const data = current().candles.map(({ time, open, high, low, close, volume }) =>
      [new Date(time * 1_000).toISOString(), open, high, low, close, volume].join(','));
    download(new Blob(['time_utc,open,high,low,close,volume\n', data.join('\n')], { type: 'text/csv;charset=utf-8' }), 'csv');
  });
  return {
    restore() {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
        if (saved && ['candles', 'bars', 'line', 'area'].includes(saved.style)) typeMenu.value = saved.style;
        if (saved && Object.hasOwn(modes, saved.scale)) scaleMenu.value = saved.scale;
        if (typeof saved?.grid === 'boolean') grid.checked = saved.grid;
        if (typeof saved?.inverted === 'boolean') inverted.checked = saved.inverted;
      } catch { /* Use the defaults. */ }
      applyScale();
      setStyle(typeMenu.value as Style);
    },
    setData, setMarket, update,
  };
}
