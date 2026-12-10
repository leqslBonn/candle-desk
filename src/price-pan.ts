import { PriceScaleMode, type IChartApi } from 'lightweight-charts';

const dragThreshold = 4;

export function enablePricePan(chart: IChartApi, canPan = () => true) {
  const element = chart.chartElement();
  function startDrag(start: MouseEvent | Touch) {
    if (!canPan()) return;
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
    function update(move: MouseEvent | Touch) {
      if (!element.isConnected || !canPan()) { finish(); return; }
      const dy = Math.abs(move.clientY - start.clientY);
      if (!unlocked && (Math.abs(move.clientX - start.clientX) + dy >= dragThreshold)) {
        // Capture this move before Lightweight Charts starts its native price scroll.
        scale.setAutoScale(false);
        unlocked = true;
      }
      pannedVertically ||= dy >= dragThreshold;
    }
    return { update, finish, signal: drag.signal };
  }

  element.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    const drag = startDrag(event);
    if (!drag) return;
    window.addEventListener('mousemove', (move) => {
      if (move.buttons & 1) drag.update(move);
      else drag.finish();
    }, { capture: true, signal: drag.signal });
    // Native mouseup runs at the document first and releases the library's price scroll.
    window.addEventListener('mouseup', drag.finish, { signal: drag.signal });
    window.addEventListener('blur', drag.finish, { signal: drag.signal });
  }, { capture: true });

  element.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) return;
    const { identifier } = event.touches[0];
    const drag = startDrag(event.touches[0]);
    if (!drag) return;
    const capture = { capture: true, passive: true, signal: drag.signal };
    const release = { passive: true, signal: drag.signal };
    window.addEventListener('touchstart', (next) => {
      if (next.touches.length > 1) drag.finish();
    }, capture);
    window.addEventListener('touchmove', (move) => {
      const touch = move.touches[0];
      if (move.touches.length === 1 && touch.identifier === identifier) drag.update(touch);
      else drag.finish();
    }, capture);
    window.addEventListener('touchend', drag.finish, release);
    window.addEventListener('touchcancel', drag.finish, release);
  }, { capture: true, passive: true });
}
