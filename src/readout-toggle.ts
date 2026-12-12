import { uiText } from './language';
const storageKey = 'candle-desk.readouts.v1';
// One row per indicator line, matching the stacked overlay in style.css.
const rowSelector = ':is(#ema-values, #rsi-values, .study-line), :scope > .indicator-legend:not(#indicator-legend, #advanced-legend)';

/** Collapses the indicator readouts to one small button, like TradingView's legend toggle. */
export function bindReadoutToggle(region: HTMLElement, button: HTMLButtonElement) {
  const count = button.querySelector<HTMLElement>('.readout-count')!;
  let collapsed = false;
  try { collapsed = localStorage.getItem(storageKey) === 'collapsed'; }
  catch { /* Readouts start expanded. */ }

  function rows() {
    return [...region.querySelectorAll<HTMLElement>(rowSelector)].filter((row) => !row.closest('[hidden]')).length;
  }

  // Writes only on change: the count sits inside the observed region, so a blind write would re-trigger the observer.
  function label() {
    const shown = String(rows());
    const text = collapsed ? uiText(`แสดงค่าอินดิเคเตอร์ (${shown})`, `Show indicator values (${shown})`) : uiText('ซ่อนค่าอินดิเคเตอร์', "Hide indicator values");
    if (button.title !== text) { button.title = text; button.setAttribute('aria-label', text); }
    if (collapsed && count.textContent !== shown) count.textContent = shown;
  }

  function apply() {
    region.classList.toggle('is-collapsed', collapsed);
    button.setAttribute('aria-expanded', String(!collapsed));
    count.hidden = !collapsed;
    label();
  }

  // Studies repaint their lines on every crosshair move; the count only matters while collapsed.
  new MutationObserver(() => { if (collapsed) label(); })
    .observe(region, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  button.addEventListener('click', () => {
    collapsed = !collapsed;
    apply();
    try { localStorage.setItem(storageKey, collapsed ? 'collapsed' : 'expanded'); }
    catch { /* The choice still applies for this session. */ }
  });
  apply();
}
