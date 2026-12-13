import type { ITimeScaleApi, Logical, Time } from 'lightweight-charts';
import { intervals, isCustomInterval, isInterval, type Interval } from './timeframes';

type CurrentInterval = { interval: Interval; available: readonly Interval[]; custom: boolean };

export function bindIntervalPicker(plot: HTMLElement, current: () => CurrentInterval, choose: (period: Interval) => void) {
  const trigger = document.querySelector<HTMLButtonElement>('#interval-open')!;
  const dialog = document.querySelector<HTMLDialogElement>('#interval-dialog')!;
  const form = document.querySelector<HTMLFormElement>('#interval-search-form')!;
  const input = document.querySelector<HTMLInputElement>('#interval-search')!;
  const results = document.getElementById('interval-results')!;
  const empty = document.getElementById('interval-empty')!;

  function exactPeriod(query: string) {
    const value = /^[dhwy]$/.test(query) ? `1${query}` : /^\d+$/.test(query) ? `${query}m` : query;
    if (isInterval(value)) return value;
    if (/^\d+$/.test(query)) return Object.keys(intervals).filter(isInterval)
      .find((interval) => intervals[interval].seconds === Number(query) * 60 && (interval.endsWith('m') || interval.endsWith('h')));
  }

  function complete(period: Interval) {
    dialog.close();
    choose(period);
  }

  function update() {
    const { available, interval, custom } = current();
    const raw = input.value.replace(/\s/g, '');
    const query = raw.toLowerCase();
    // Capital M means months (1M), as on TradingView and Binance; lowercase m means minutes.
    const monthly = /^\d*M$/.test(raw) ? (raw === 'M' ? '1M' : raw) : undefined;
    const exact = monthly && isInterval(monthly) ? monthly : exactPeriod(query);
    const matching = available.filter((item) => item === exact || item.startsWith(query)
      || intervals[item].label.replace(/\s/g, '').includes(query));
    // A typed custom size such as 45m or 2d is offered on its own when the market can build it.
    if (exact && custom && isCustomInterval(exact) && !matching.includes(exact)) matching.unshift(exact);
    results.replaceChildren(...matching.map((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.period = option;
      if (option === interval) button.setAttribute('aria-current', 'true');
      button.textContent = `${option} · ${intervals[option].label}`;
      button.addEventListener('click', () => complete(option));
      return button;
    }));
    empty.hidden = matching.length > 0;
    return { matching, exact };
  }

  function open(seed = '') {
    if (document.querySelector('dialog[open]')) return;
    input.value = seed;
    update();
    dialog.showModal();
    input.focus();
    input.setSelectionRange(seed.length, seed.length);
  }

  trigger.addEventListener('click', () => open());
  input.addEventListener('input', update);
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    results.querySelector<HTMLButtonElement>('button')?.focus();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const { matching, exact } = update();
    if (exact && matching.includes(exact)) complete(exact);
    else if (matching.length === 1) complete(matching[0]);
  });
  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey
      || document.querySelector('dialog[open]')
      || (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role="menu"]'))) return;
    if (event.key.toLowerCase() === 'i') {
      event.preventDefault();
      open();
    } else if (event.target === plot && /^[0-9]$/.test(event.key)) {
      event.preventDefault();
      open(event.key);
    }
  });
}

export function bindChartMenu(plot: HTMLElement, timeScale: ITimeScaleApi<Time>, actions: {
  hasBars(): boolean;
  resetPriceScale(): void;
}) {
  const menu = document.getElementById('chart-menu')!;
  const trigger = document.querySelector<HTMLButtonElement>('#chart-menu-open')!;
  const grid = document.querySelector<HTMLInputElement>('#chart-grid')!;
  const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('button'));
  const gridItem = items.find((item) => item.dataset.chartCommand === 'grid')!;
  let opener: HTMLElement = trigger;
  let anchor = 0.5;

  function close(restoreFocus: boolean) {
    if (menu.hidden) return;
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) opener.focus({ preventScroll: true });
  }

  function open(x: number, y: number, from: HTMLElement, anchorX?: number) {
    if (document.querySelector('dialog[open]')) return;
    opener = from;
    const width = timeScale.width();
    anchor = anchorX === undefined || width <= 0 ? 0.5 : Math.max(0, Math.min(1, anchorX / width));
    for (const item of items) item.disabled = item.hasAttribute('data-needs-bars') && !actions.hasBars();
    gridItem.setAttribute('aria-checked', String(grid.checked));
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    const gap = 8;
    const viewportWidth = document.documentElement.clientWidth;
    menu.style.left = `${Math.max(gap, Math.min(x, viewportWidth - menu.offsetWidth - gap))}px`;
    menu.style.top = `${Math.max(gap, Math.min(y, innerHeight - menu.offsetHeight - gap))}px`;
    items.find((item) => !item.disabled)?.focus({ preventScroll: true });
  }

  function zoom(factor: number) {
    const range = timeScale.getVisibleLogicalRange();
    if (!range) return;
    const width = range.to - range.from;
    const min = 4;
    const max = Math.max(min, timeScale.width() / timeScale.options().minBarSpacing);
    if ((width <= min && factor < 1) || (width >= max && factor > 1)) return;
    const next = Math.max(min, Math.min(max, width * factor));
    const from = range.from + (width - next) * anchor;
    timeScale.setVisibleLogicalRange({ from: from as Logical, to: (from + next) as Logical });
  }

  const click = (id: string) => document.getElementById(id)?.click();
  const commands: Record<string, () => void> = {
    'zoom-in': () => zoom(0.8),
    'zoom-out': () => zoom(1.25),
    autoscale: () => actions.resetPriceScale(),
    latest: () => click('latest'),
    grid: () => grid.click(),
    interval: () => click('interval-open'),
    settings: () => click('chart-options'),
  };
  for (const item of items) item.addEventListener('click', () => {
    close(true);
    commands[item.dataset.chartCommand!]?.();
  });
  plot.addEventListener('contextmenu', (event) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    const x = event.clientX - plot.getBoundingClientRect().left;
    open(event.clientX, event.clientY, plot, x);
  });
  plot.addEventListener('keydown', (event) => {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
    event.preventDefault();
    const bounds = plot.getBoundingClientRect();
    open(bounds.left + 16, bounds.top + 16, plot);
  });
  trigger.addEventListener('click', () => {
    if (!menu.hidden) { close(true); return; }
    const bounds = trigger.getBoundingClientRect();
    open(bounds.left, bounds.bottom + 5, trigger);
  });
  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Tab') {
      close(true);
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const available = items.filter((item) => !item.disabled);
      const index = available.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? available.length - 1
        : (index + (event.key === 'ArrowUp' ? -1 : 1) + available.length) % available.length;
      const target = available[next];
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    }
  });
  menu.addEventListener('focusout', ({ relatedTarget }) => {
    if (!(relatedTarget instanceof Node) || !menu.contains(relatedTarget)) close(false);
  });
  document.addEventListener('pointerdown', ({ target }) => {
    if (target instanceof Node && !menu.contains(target) && !trigger.contains(target)) close(false);
  }, true);
  document.addEventListener('scroll', ({ target }) => { if (target !== menu) close(false); }, true);
  window.addEventListener('resize', () => close(false));
}
