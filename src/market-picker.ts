import { loadDirectory, loadRankedMarkets, type Market, type MarketTicker } from './markets';
import { forexMarkets, pairName } from './fx-markets';
import type { DeskState } from './state-store';
import { isWatchlistOrder, type WatchlistOrder } from './state-schema';
import { coinLogoEvents, setCoinLogo } from './coin-logos';
import { isRatio, parseRatioQuery, ratioDigits, ratioLegs, ratioMarket, type RatioMarket } from './ratio';
import { capMarket, searchCaps } from './market-cap';

const priceFormats = new Map<number, Intl.NumberFormat>();
const bigCap = new Set([
  'BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'DOGE', 'ADA', 'TRX', 'LINK', 'BCH',
  'XLM', 'HBAR', 'SUI', 'AVAX', 'TON', 'DOT', 'LTC', 'UNI', 'ZEC', 'NEAR',
]);
const watchlistKey = 'candle-desk.watchlist-open.v1';
const watchlistPresetKey = 'candle-desk.watchlist-wide.v1';
const watchlistWidthKey = 'candle-desk.watchlist-width.v1';
const minimumWatchlistWidth = 204;
const maximumWatchlistWidth = 520;
const wideTableWidth = 304;
const orderKey = 'watchlist:config';
type Group = keyof WatchlistOrder;
const groupNames: Record<Group, string> = { bigcap: 'Big Cap', fast: 'ซิ่ง' };
export const percent = new Intl.NumberFormat('en-US', {
  style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero',
});

export function formatPrice(value: number, digits: number) {
  let format = priceFormats.get(digits);
  if (!format) {
    format = new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    priceFormats.set(digits, format);
  }
  return format.format(value);
}

export function direction(value: number) {
  return value === 0 ? 'flat' : value > 0 ? 'up' : 'down';
}

export function bindMarketPicker(
  state: DeskState,
  onSelect: (market: Market) => void,
  onDirectory: (markets: Map<string, Market>) => void,
) {
  const panel = document.getElementById('markets')!;
  const slot = document.getElementById('markets-slot')!;
  const resize = document.getElementById('watchlist-resize')!;
  const dialog = document.querySelector<HTMLDialogElement>('#markets-dialog')!;
  const trigger = document.getElementById('markets-trigger')!;
  const close = document.getElementById('markets-close')!;
  const size = document.getElementById('market-size')!;
  const search = document.querySelector<HTMLInputElement>('#market-search')!;
  const list = document.getElementById('market-list')!;
  const summary = document.getElementById('market-summary')!;
  const note = document.getElementById('market-feedback')!;
  const retry = document.getElementById('markets-retry')!;
  const bigCapButton = document.getElementById('markets-bigcap')!;
  const fastButton = document.getElementById('markets-fast')!;
  const favoritesButton = document.getElementById('markets-favorites')!;
  const forexButton = document.getElementById('markets-forex')!;
  const forexDialog = document.querySelector<HTMLDialogElement>('#forex-markets-dialog')!;
  const forexList = document.getElementById('forex-market-list')!;
  const watchlistToggle = document.getElementById('watchlist-toggle')!;
  const editor = document.querySelector<HTMLDialogElement>('#watchlist-editor')!;
  const editorPair = document.querySelector<HTMLSelectElement>('#watchlist-editor-pair')!;
  const up = document.querySelector<HTMLButtonElement>('#watchlist-up')!;
  const down = document.querySelector<HTMLButtonElement>('#watchlist-down')!;
  const move = document.querySelector<HTMLButtonElement>('#watchlist-move')!;
  const editorStatus = document.getElementById('watchlist-editor-status')!;
  const workspace = document.querySelector<HTMLElement>('main.workspace')!;
  const mobile = matchMedia('(max-width: 980px)');

  let directory: Map<string, Market> | undefined;
  let directoryTime = 0;
  let markets: MarketTicker[] = [];
  let activeSymbol = 'BTCUSDT';
  let loading = false;
  let failed = false;
  let group: Group = 'bigcap';
  let favoritesOnly = false;
  let watchlistOpen = true;
  let watchlistWide = false;
  let watchlistWidth: number | null = null;
  try { watchlistOpen = localStorage.getItem(watchlistKey) !== 'false'; } catch { /* Default to open. */ }
  try {
    watchlistWide = localStorage.getItem(watchlistPresetKey) === 'true';
    const savedWidth = Number(localStorage.getItem(watchlistWidthKey));
    if (Number.isInteger(savedWidth) && savedWidth >= minimumWatchlistWidth && savedWidth <= maximumWatchlistWidth) {
      watchlistWidth = savedWidth;
    }
  } catch { /* Use the default width. */ }
  let favorites = '';
  let orderSignature = '';

  function order(): WatchlistOrder {
    const saved = state.items()[orderKey];
    return saved && isWatchlistOrder(saved) ? saved : { bigcap: [], fast: [] };
  }

  function groupOf(market: Market, saved: WatchlistOrder): Group {
    if (saved.bigcap.includes(market.symbol)) return 'bigcap';
    if (saved.fast.includes(market.symbol)) return 'fast';
    return bigCap.has(market.base) ? 'bigcap' : 'fast';
  }

  function getRows(saved: WatchlistOrder, selectedGroup?: Group, showFavorites = false) {
    const favorites = showFavorites ? state.items() : {};
    const pinned = new Set([...saved.bigcap, ...saved.fast]);
    const rows = markets.filter((market, index) =>
      (showFavorites ? favorites[`favorite:${market.symbol}`] === true : index < 100 || pinned.has(market.symbol))
      && (!selectedGroup || groupOf(market, saved) === selectedGroup));
    if (!selectedGroup) return rows;
    if (selectedGroup === 'fast') rows.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
    const positions = new Map(saved[selectedGroup].map((symbol, index) => [symbol, index]));
    return rows.sort((a, b) => (positions.get(a.symbol) ?? positions.size) - (positions.get(b.symbol) ?? positions.size));
  }

  function tickerPrice(symbol: string) {
    return markets.find((market) => market.symbol === symbol)?.price;
  }

  function resolveRatio(legs: readonly [string, string]): RatioMarket | undefined {
    const first = directory?.get(legs[0]);
    const second = directory?.get(legs[1]);
    if (!first || !second) return;
    const top = tickerPrice(first.symbol);
    const bottom = tickerPrice(second.symbol);
    return ratioMarket(first, second, top && bottom ? top / bottom : undefined);
  }

  function resolve(symbol: string): Market | undefined {
    const legs = ratioLegs(symbol);
    if (legs) return resolveRatio(legs);
    const cap = capMarket(symbol);
    return cap?.symbol === symbol ? cap : directory?.get(symbol);
  }

  /** A ratio or market cap row, which has no Binance 24h ticker of its own. */
  function derivedRow(market: Market) {
    const button = document.createElement('button');
    button.className = 'market-row ratio-row';
    button.type = 'button';
    button.dataset.symbol = market.symbol;
    button.setAttribute('aria-label', isRatio(market) ? `อัตราส่วน ${pairName(market)}` : market.name);
    button.setAttribute('aria-current', String(market.symbol === activeSymbol));
    const name = document.createElement('span');
    const badge = document.createElement('span');
    const text = document.createElement('span');
    const value = document.createElement('span');
    const kind = document.createElement('span');
    name.className = 'market-ticker';
    name.title = market.name;
    badge.className = 'ticker-monogram';
    badge.style.setProperty('--ticker-hue', String((market.base.charCodeAt(0) * 29) % 360));
    badge.setAttribute('aria-hidden', 'true');
    setCoinLogo(badge, market);
    name.append(badge, text);
    kind.className = 'ratio-kind';
    if (isRatio(market)) {
      text.textContent = pairName(market);
      const top = tickerPrice(market.legs[0].symbol);
      const bottom = tickerPrice(market.legs[1].symbol);
      const ratio = top && bottom ? top / bottom : undefined;
      value.textContent = ratio === undefined ? '—' : formatPrice(ratio, ratioDigits(ratio));
      value.title = `${market.name} จากราคาล่าสุด`;
      kind.textContent = 'Ratio';
      kind.title = 'คำนวณจากสองคู่ USDT บน Binance Spot';
    } else {
      text.textContent = market.symbol;
      value.textContent = 'มูลค่าตลาด';
      value.title = market.name;
      kind.textContent = 'Cap';
      kind.title = 'เก็บจาก CoinGecko ทุกเหรียญที่ติดตาม';
    }
    button.append(name, value, kind);
    return button;
  }

  function favoriteDerived() {
    return Object.keys(state.items()).flatMap((key) => {
      const market = key.startsWith('favorite:') ? resolve(key.slice(9)) : undefined;
      return market?.source ? [market] : [];
    });
  }

  function render() {
    const query = search.value.trim().toUpperCase().replace(/[\s/_-]/g, '');
    const typedRatio = parseRatioQuery(search.value);
    const saved = order();
    const visible = getRows(saved, query ? undefined : group, favoritesOnly);
    const rows = visible.filter((market) =>
      market.symbol.includes(query) || pairName(market).replace('/', '').includes(query)
      || market.name.toUpperCase().replace(/\s/g, '').includes(query));
    const searchedRatio = typedRatio && resolveRatio(typedRatio);
    const ratios: Market[] = searchedRatio ? [searchedRatio] : query ? searchCaps(query) : favoritesOnly ? favoriteDerived() : [];
    const focused = list.contains(document.activeElement)
      ? (document.activeElement as HTMLButtonElement).dataset.symbol
      : undefined;
    const fragment = document.createDocumentFragment();
    let nextFocus: HTMLButtonElement | undefined;
    for (const ratio of ratios) {
      const button = derivedRow(ratio);
      fragment.append(button);
      if (ratio.symbol === focused) nextFocus = button;
    }
    for (const row of rows) {
      const button = document.createElement('button');
      button.className = 'market-row';
      button.type = 'button';
      button.dataset.symbol = row.symbol;
      button.setAttribute('aria-label', pairName(row));
      button.setAttribute('aria-current', String(row.symbol === activeSymbol));
      const base = document.createElement('span');
      const badge = document.createElement('span');
      const value = document.createElement('span');
      const difference = document.createElement('span');
      const change = document.createElement('span');
      base.className = 'market-ticker';
      badge.className = 'ticker-monogram';
      badge.style.setProperty('--ticker-hue', String((row.base.charCodeAt(0) * 29) % 360));
      badge.setAttribute('aria-hidden', 'true');
      setCoinLogo(badge, row);
      const text = document.createElement('span');
      text.textContent = row.base;
      base.append(badge, text);
      base.title = row.name;
      value.textContent = formatPrice(row.price, row.digits);
      value.title = value.textContent;
      difference.textContent = (row.priceChange > 0 ? '+' : '') + formatPrice(row.priceChange, row.digits);
      difference.className = 'market-difference';
      difference.dataset.direction = direction(row.priceChange);
      change.textContent = percent.format(row.change);
      change.title = `${change.textContent} · ${difference.textContent} USDT`;
      change.dataset.direction = direction(row.change);
      button.append(base, value, difference, change);
      fragment.append(button);
      if (row.symbol === focused) nextFocus = button;
    }
    list.replaceChildren(fragment);
    nextFocus?.focus({ preventScroll: true });
    summary.textContent = searchedRatio ? `อัตราส่วน ${pairName(searchedRatio)} · ${rows.length} คู่ที่ตรงด้วย`
      : query ? `${rows.length + ratios.length} ผลการค้นหาใน${favoritesOnly ? 'รายการโปรด' : 'ทั้งสองกลุ่ม'}`
      : favoritesOnly ? `${visible.length + ratios.length} คู่โปรดในกลุ่ม`
      : markets.length ? `${visible.length} คู่ · ${saved[group].length ? 'จัดลำดับเอง' : group === 'fast' ? 'เรียงตามขนาดการเปลี่ยนแปลง 24 ชม.' : 'เรียงตามมูลค่าซื้อขาย 24 ชม.'}`
        : 'กำลังจัดรายการคู่';
    summary.classList.toggle('is-searching', Boolean(query));
    note.textContent = failed ? 'อัปเดตรายการจาก Binance ไม่ได้'
      : !markets.length ? 'กำลังโหลดรายการจาก Binance…'
        : favoritesOnly && !visible.length && !ratios.length ? 'กดดาวที่หัวกราฟเพื่อบันทึกคู่โปรด'
          : !rows.length && !ratios.length
            ? search.value.includes('/') ? 'ไม่พบอัตราส่วนนี้ ลองพิมพ์แบบ ETH/BTC (ทั้งสองขาต้องมีคู่ USDT)' : 'ไม่พบคู่ที่ค้นหา'
            : '';
    note.hidden = !note.textContent;
    retry.hidden = !failed;
  }

  function otherGroup(): Group { return group === 'bigcap' ? 'fast' : 'bigcap'; }

  function paintEditor(preferred = editorPair.value) {
    if (!editor.open) return;
    const rows = getRows(order(), group);
    editorPair.replaceChildren(...rows.map((market) => new Option(pairName(market), market.symbol)));
    if (rows.some(({ symbol }) => symbol === preferred)) editorPair.value = preferred;
    editorPair.disabled = !rows.length;
    up.disabled = editorPair.selectedIndex <= 0;
    down.disabled = editorPair.selectedIndex < 0 || editorPair.selectedIndex >= rows.length - 1;
    move.disabled = !rows.length;
    move.textContent = `ย้ายไป ${groupNames[otherGroup()]}`;
  }

  function saveOrder(next: WatchlistOrder, message: string) {
    if (next.bigcap.length + next.fast.length > 200) {
      editorStatus.textContent = 'รายการที่จัดเองเต็มแล้ว';
      return;
    }
    state.write(orderKey, next);
    editorStatus.textContent = message;
  }

  function reorder(direction: number) {
    const saved = order();
    const rows = getRows(saved, group).map(({ symbol }) => symbol);
    const at = rows.indexOf(editorPair.value);
    const to = at + direction;
    if (at < 0 || to < 0 || to >= rows.length) return;
    [rows[at], rows[to]] = [rows[to], rows[at]];
    const orderForGroup = new Set(rows);
    saveOrder({ ...saved, [group]: [...rows, ...saved[group].filter((symbol) => !orderForGroup.has(symbol))] }, 'บันทึกลำดับแล้ว');
  }

  document.getElementById('watchlist-edit')!.addEventListener('click', () => {
    document.getElementById('watchlist-editor-title')!.textContent = `จัดรายการ ${groupNames[group]}`;
    editorStatus.textContent = '';
    editor.showModal();
    paintEditor(activeSymbol);
  });
  editorPair.addEventListener('change', () => { editorStatus.textContent = ''; paintEditor(); });
  up.addEventListener('click', () => reorder(-1));
  down.addEventListener('click', () => reorder(1));
  move.addEventListener('click', () => {
    const pair = editorPair.value;
    if (!pair) return;
    const next = otherGroup();
    const saved = order();
    saveOrder({ ...saved, [group]: saved[group].filter((symbol) => symbol !== pair),
      [next]: [...saved[next], pair] }, `ย้าย ${pair} ไป ${groupNames[next]} แล้ว`);
  });

  async function refresh() {
    if (loading) return;
    if (!navigator.onLine) {
      failed = true;
      render();
      return;
    }
    loading = true;
    if (failed) {
      failed = false;
      render();
    }
    try {
      if (!directory || Date.now() - directoryTime > 15 * 60_000) {
        directory = await loadDirectory();
        directoryTime = Date.now();
        onDirectory(directory);
      }
      markets = await loadRankedMarkets(directory);
    } catch {
      failed = true;
    } finally {
      loading = false;
      render();
      paintEditor();
    }
  }

  search.addEventListener('input', () => {
    list.scrollTop = 0;
    render();
  });
  search.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !dialog.open && !event.isComposing) {
      trigger.focus();
      return;
    }
    if (event.key !== 'Enter' || event.isComposing || !search.value.trim()) return;
    const query = search.value.trim().toUpperCase().replace(/[\s/_-]/g, '');
    const results = Array.from(list.querySelectorAll<HTMLButtonElement>('[data-symbol]'));
    const ratio = parseRatioQuery(search.value)?.join('/');
    const match = results.find(({ dataset }) => dataset.symbol === ratio || dataset.symbol === query || dataset.symbol === `${query}USDT`);
    const target = match ?? (results.length === 1 ? results[0] : undefined);
    if (!target) return;
    event.preventDefault();
    target.click();
    if (!mobile.matches) trigger.focus();
  });
  function setGroup(next: typeof group) {
    group = next;
    bigCapButton.setAttribute('aria-pressed', String(next === 'bigcap'));
    fastButton.setAttribute('aria-pressed', String(next === 'fast'));
    search.value = '';
    list.scrollTop = 0;
    render();
  }
  bigCapButton.addEventListener('click', () => setGroup('bigcap'));
  fastButton.addEventListener('click', () => setGroup('fast'));
  favoritesButton.addEventListener('click', () => {
    favoritesOnly = !favoritesOnly;
    favoritesButton.setAttribute('aria-pressed', String(favoritesOnly));
    render();
  });
  forexButton.addEventListener('click', () => {
    const saved = state.items();
    forexList.replaceChildren(...forexMarkets.map((market) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = pairName(market);
      if (saved[`favorite:${market.symbol}`] === true) {
        const star = document.createElement('span');
        star.textContent = ' ★';
        star.setAttribute('aria-hidden', 'true');
        button.append(star);
      }
      button.setAttribute('aria-current', String(market.symbol === activeSymbol));
      button.addEventListener('click', () => { onSelect(market); forexDialog.close(); });
      return button;
    }));
    if (dialog.open) dialog.close();
    forexDialog.showModal();
  });
  state.subscribe(() => {
    const next = Object.keys(state.items()).filter((key) => key.startsWith('favorite:')).sort().join(',');
    const nextOrder = JSON.stringify(order());
    if (nextOrder !== orderSignature) {
      orderSignature = nextOrder;
      render();
      paintEditor();
    }
    if (favorites !== next) {
      favorites = next;
      if (favoritesOnly) render();
    }
  });
  list.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const symbol = event.target.closest<HTMLButtonElement>('[data-symbol]')?.dataset.symbol;
    const market = symbol && resolve(symbol);
    if (!market) return;
    onSelect(market);
    if (dialog.open) dialog.close();
  });
  function focusSearch() {
    if (mobile.matches && !dialog.open) {
      dialog.append(panel);
      dialog.showModal();
    }
    if (!mobile.matches && !watchlistOpen) showWatchlist(true);
    search.focus();
    search.select();
  }
  trigger.addEventListener('click', focusSearch);
  window.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.defaultPrevented || event.repeat || event.isComposing
      || event.ctrlKey || event.metaKey || event.altKey
      || document.querySelector('dialog[open]')
      || (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]'))) return;
    event.preventDefault();
    focusSearch();
  });
  function widthLimit() {
    return Math.min(maximumWatchlistWidth, Math.round(workspace.clientWidth * .48));
  }
  function clampWidth(width: number) {
    return Math.max(minimumWatchlistWidth, Math.min(widthLimit(), Math.round(width)));
  }
  function updateWidth() {
    const custom = !mobile.matches && watchlistWidth !== null ? clampWidth(watchlistWidth) : null;
    const wide = custom === null ? watchlistWide : custom >= wideTableWidth;
    if (custom === null) workspace.style.removeProperty('--watchlist-width');
    else workspace.style.setProperty('--watchlist-width', `${custom}px`);
    workspace.classList.toggle('watchlist-wide', wide);
    size.setAttribute('aria-pressed', String(wide));
    size.title = wide ? 'ย่อรายการเหรียญ' : 'ขยายตารางเหรียญ';
    if (mobile.matches || !watchlistOpen) return;
    resize.setAttribute('aria-valuemin', String(minimumWatchlistWidth));
    resize.setAttribute('aria-valuemax', String(widthLimit()));
    resize.setAttribute('aria-valuenow', String(custom ?? Math.round(slot.getBoundingClientRect().width)));
  }
  function saveWidth() {
    try {
      if (watchlistWidth === null) localStorage.removeItem(watchlistWidthKey);
      else localStorage.setItem(watchlistWidthKey, String(watchlistWidth));
    } catch { /* Keep the width for this session. */ }
  }
  function updateVisibility() {
    workspace.classList.toggle('watchlist-collapsed', !mobile.matches && !watchlistOpen);
    slot.hidden = !mobile.matches && !watchlistOpen;
    updateWidth();
    watchlistToggle.setAttribute('aria-expanded', String(watchlistOpen));
    if (mobile.matches) trigger.setAttribute('aria-haspopup', 'dialog');
    else trigger.removeAttribute('aria-haspopup');
  }
  function showWatchlist(next: boolean) {
    watchlistOpen = next;
    try { localStorage.setItem(watchlistKey, String(next)); } catch { /* Keep the setting for this session. */ }
    updateVisibility();
  }
  watchlistToggle.addEventListener('click', () => showWatchlist(!watchlistOpen));
  size.addEventListener('click', () => {
    watchlistWide = !workspace.classList.contains('watchlist-wide');
    watchlistWidth = null;
    saveWidth();
    try { localStorage.setItem(watchlistPresetKey, String(watchlistWide)); } catch { /* Keep the setting for this session. */ }
    updateWidth();
  });
  let drag: { pointer: number; x: number; width: number; previous: number | null } | undefined;
  resize.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    drag = { pointer: event.pointerId, x: event.clientX, width: slot.getBoundingClientRect().width, previous: watchlistWidth };
    resize.setPointerCapture(event.pointerId);
  });
  resize.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointer || mobile.matches) return;
    watchlistWidth = clampWidth(drag.width + drag.x - event.clientX);
    updateWidth();
  });
  resize.addEventListener('pointerup', (event) => {
    if (event.pointerId !== drag?.pointer) return;
    drag = undefined;
    saveWidth();
  });
  resize.addEventListener('lostpointercapture', (event) => {
    if (event.pointerId !== drag?.pointer) return;
    watchlistWidth = drag.previous;
    drag = undefined;
    updateWidth();
  });
  resize.addEventListener('keydown', (event) => {
    const current = slot.getBoundingClientRect().width;
    const widths: Record<string, number> = {
      ArrowLeft: current + 24, ArrowRight: current - 24, Home: minimumWatchlistWidth, End: widthLimit(),
    };
    if (!Object.hasOwn(widths, event.key)) return;
    event.preventDefault();
    watchlistWidth = clampWidth(widths[event.key]);
    updateWidth();
    saveWidth();
  });
  window.addEventListener('resize', updateWidth);
  close.addEventListener('click', () => {
    if (dialog.open) dialog.close();
    else { showWatchlist(false); watchlistToggle.focus(); }
  });
  mobile.addEventListener('change', () => {
    if (!mobile.matches) {
      if (dialog.open) dialog.close();
      slot.append(panel);
    }
    updateVisibility();
  });
  updateVisibility();
  retry.addEventListener('click', () => void refresh());
  window.addEventListener('online', () => void refresh());
  coinLogoEvents.addEventListener('change', () => {
    for (const button of list.querySelectorAll<HTMLElement>('[data-symbol]')) {
      const market = resolve(button.dataset.symbol!);
      const badge = button.querySelector<HTMLElement>('.ticker-monogram');
      if (market && badge) setCoinLogo(badge, market);
    }
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') void refresh();
  }, 120_000);

  return {
    refresh,
    /** A directory pair or a canonical ratio key such as `ETHUSDT/BTCUSDT`. */
    resolve,
    find(query: string) {
      const symbol = query.trim().toUpperCase().replace(/[\s/_-]/g, '');
      return directory?.get(symbol.endsWith('USDT') ? symbol : `${symbol}USDT`);
    },
    ranked() { return markets.slice(0, 100); },
    select(symbol: string) {
      activeSymbol = symbol;
      for (const button of list.querySelectorAll<HTMLButtonElement>('[data-symbol]')) {
        button.setAttribute('aria-current', String(button.dataset.symbol === activeSymbol));
      }
    },
  };
}
