import type { IChartApi } from 'lightweight-charts';

/**
 * Lets a finger drag the price scale up or down to stretch it, as a mouse can.
 *
 * Charts keep `handleScroll.vertTouchDrag` off so a vertical swipe over the candles
 * scrolls the page. Lightweight Charts reads that same option on the price axis, so
 * on a phone a swipe there scrolled the page instead of scaling. While one finger is
 * down on a price axis, this turns the option on (the library reads it at the first
 * move), and turns it off again when the finger lifts.
 */
export function enableTouchPriceScale(chart: IChartApi) {
  const element = chart.chartElement();
  let axisDrag = false;
  const set = (on: boolean) => {
    if (axisDrag === on) return;
    axisDrag = on;
    chart.applyOptions({ handleScroll: { vertTouchDrag: on } });
  };

  function onPriceAxis(touch: Touch) {
    const box = element.getBoundingClientRect();
    const x = touch.clientX - box.left;
    const y = touch.clientY - box.top;
    const left = chart.priceScale('left').width();
    const pane = chart.timeScale().width();
    const bottom = box.height - chart.timeScale().height();
    return y >= 0 && y < bottom && ((x >= 0 && x < left) || (x >= left + pane && x < box.width));
  }

  // Capture runs before the library's own touchstart on the axis canvas.
  element.addEventListener('touchstart', (event) => {
    set(event.touches.length === 1 && onPriceAxis(event.touches[0]));
  }, { capture: true, passive: true });
  const release = (event: TouchEvent) => { if (!event.touches.length) set(false); };
  window.addEventListener('touchend', release, { passive: true });
  window.addEventListener('touchcancel', release, { passive: true });
}
