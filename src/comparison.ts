import { uiText } from './language';
import { LineSeries, type IChartApi, type ISeriesApi } from 'lightweight-charts';
import { BinanceFeed, type Candle, type Interval } from './binance';
import { hasBinanceBars, type Market } from './markets';
import { balanceStudyPanes } from './study-panes';

export function relativeCloses(first: readonly Candle[], second: readonly Candle[]) {
  const byTime = new Map(second.map((row) => [row.time, row.close]));
  const common = first.filter((candle) => byTime.has(candle.time));
  const base = common[0];
  if (!base) return { primary: [], other: [] };
  const reference = byTime.get(base.time)!;
  return {
    primary: common.map(({ time, close }) => ({ time, value: (close / base.close - 1) * 100 })),
    other: common.map(({ time }) => ({ time, value: (byTime.get(time)! / reference - 1) * 100 })),
  };
}

export function bindComparison(chart: IChartApi, picker: {
  find(query: string): Market | undefined;
  ranked(): Market[];
}, current: () => { market: Market; interval: Interval; visible: readonly Candle[]; replay: boolean }) {
  const dialog = document.querySelector<HTMLDialogElement>('#compare-dialog')!;
  const form = document.querySelector<HTMLFormElement>('#compare-form')!;
  const input = document.querySelector<HTMLInputElement>('#compare-symbol')!;
  const list = document.querySelector<HTMLDataListElement>('#compare-symbols')!;
  const feedback = document.getElementById('compare-feedback')!;
  const status = document.getElementById('compare-status')!;
  const clear = document.querySelector<HTMLButtonElement>('#compare-clear')!;
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2, signDisplay: 'exceptZero' });
  let selected: Market | undefined;
  let first: ISeriesApi<'Line'> | undefined;
  let second: ISeriesApi<'Line'> | undefined;
  let candles: Candle[] = [];
  let failed = false;

  function clearPane() {
    if (first) chart.removeSeries(first);
    if (second) chart.removeSeries(second);
    if (first || second) balanceStudyPanes(chart);
    first = second = undefined;
  }
  function draw() {
    const now = current();
    const supported = hasBinanceBars(now.market);
    status.hidden = !selected || !supported;
    if (!selected || now.replay || !supported) {
      clearPane();
      status.textContent = selected ? uiText('พักกราฟเปรียบเทียบระหว่างเล่นย้อนหลัง', "Comparison is paused during Replay.") : '';
      return;
    }
    const data = relativeCloses(now.visible, candles);
    if (!data.primary.length) {
      clearPane();
      status.textContent = failed ? uiText(`โหลด ${selected.base} ไม่ได้`, `Could not load ${selected.base}.`) : uiText(`กำลังรอแท่งที่เทียบกับ ${selected.base}`, `Waiting for candles to compare with ${selected.base}.`);
      return;
    }
    if (!first || !second) {
      const index = chart.panes().length;
      const priceFormat = { type: 'custom' as const, minMove: 0.01, formatter: (value: number) => `${number.format(value)}%` };
      first = chart.addSeries(LineSeries, { color: '#79bdff', priceFormat, priceLineVisible: false }, index);
      second = chart.addSeries(LineSeries, { color: '#e5bf70', priceFormat, priceLineVisible: false }, index);
      balanceStudyPanes(chart, index);
    }
    first.setData(data.primary);
    second.setData(data.other);
    status.textContent = `${now.market.base} ${number.format(data.primary.at(-1)!.value)}% · ${selected.base} ${number.format(data.other.at(-1)!.value)}%`;
  }
  const feed = new BinanceFeed({
    status(state) { failed = state === 'error'; if (failed) draw(); },
    history(rows) { candles = rows; draw(); },
    candle() { draw(); },
    historyStatus() {},
  });
  function reset() {
    candles = [];
    failed = false;
    if (selected && selected.symbol === current().market.symbol) {
      selected = undefined;
      clear.disabled = true;
    }
    if (selected && hasBinanceBars(current().market)) feed.select(selected.symbol, current().interval);
    else feed.stop();
    draw();
  }
  document.getElementById('compare-open')!.addEventListener('click', () => {
    list.replaceChildren(...picker.ranked().map((row) => new Option(row.name, row.base)));
    feedback.textContent = '';
    input.value = selected?.base ?? '';
    dialog.showModal();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const market = picker.find(input.value);
    if (!market || market.symbol === current().market.symbol) {
      feedback.textContent = market ? uiText('เลือกตัวที่ต่างจากกราฟหลัก', "Choose a different symbol from the main chart.") : uiText('ไม่พบเหรียญหรือหุ้นนี้บน Binance', "This symbol was not found on Binance.");
      return;
    }
    selected = market;
    clear.disabled = false;
    reset();
    dialog.close();
  });
  clear.addEventListener('click', () => {
    selected = undefined;
    clear.disabled = true;
    reset();
    dialog.close();
  });
  window.addEventListener('online', () => { if (selected && hasBinanceBars(current().market)) feed.reconnect(); });
  window.addEventListener('offline', () => { if (selected && hasBinanceBars(current().market)) feed.reconnect(); });
  return { update: draw, reset };
}
