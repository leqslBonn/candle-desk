import { PriceScaleMode, type IChartApi } from 'lightweight-charts';

const dragThreshold = 4;

export function enableMousePricePan(chart: IChartApi, canPan = () => true) {
  const element = chart.chartElement();
  element.addEventListener('mousedown', (start) => {
    if (start.button !== 0 || !canPan()) return;
    const bounds = element.getBoundingClientRect();
    const left = chart.priceScale('left').width();
    const x = start.clientX - bounds.left - left;
    const y = start.clientY - bounds.top;
    if (x < 0 || x >= chart.timeScale().width() || y < 0 || y >= chart.panes()[0].getHeight()) return;

    const scale = chart.priceScale('right');
    const { autoScale, mode } = scale.options();
    if (!autoScale || mode === PriceScaleMode.Percentage || mode === PriceScaleMode.IndexedTo100
        || !scale.getVisibleRange()) return;

    const drag = new AbortController();
    let unlocked = false;
    let pannedVertically = false;
    const finish = () => {
      drag.abort();
      if (unlocked && !pannedVertically && element.isConnected) scale.setAutoScale(true);
    };
    window.addEventListener('mousemove', (move) => {
      if (!(move.buttons & 1) || !element.isConnected) { finish(); return; }
      const dy = Math.abs(move.clientY - start.clientY);
      if (!unlocked && (Math.abs(move.clientX - start.clientX) + dy >= dragThreshold)) {
        // Capture this move before Lightweight Charts starts its native price scroll.
        scale.setAutoScale(false);
        unlocked = true;
      }
      pannedVertically ||= dy >= dragThreshold;
    }, { capture: true, signal: drag.signal });
    // Native mouseup runs at the document first and releases the library's price scroll.
    window.addEventListener('mouseup', finish, { signal: drag.signal });
    window.addEventListener('blur', finish, { signal: drag.signal });
  }, { capture: true });
}
