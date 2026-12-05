import { loadDirectory, loadRankedMarkets, type Market, type MarketTicker } from './markets';
import { forexMarkets, pairName } from './fx-markets';
import type { DeskState } from './state-store';

const priceFormats = new Map<number, Intl.NumberFormat>();
const bigCap = new Set([
  'BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'DOGE', 'ADA', 'TRX', 'LINK', 'BCH',
  'XLM', 'HBAR', 'SUI', 'AVAX', 'TON', 'DOT', 'LTC', 'UNI', 'ZEC', 'NEAR',
]);
const watchlistKey = 'candle-desk.watchlist-open.v1';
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
  const dialog = document.querySelector<HTMLDialogElement>('#markets-dialog')!;
  const trigger = document.getElementById('markets-trigger')!;
  const close = document.getElementById('markets-close')!;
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
  const workspace = document.querySelector<HTMLElement>('main.workspace')!;
  const mobile = matchMedia('(max-width: 980px)');

  let directory: Map<string, Market> | undefined;
  let directoryTime = 0;
  let markets: MarketTicker[] = [];
  let activeSymbol = 'BTCUSDT';
  let loading = false;
  let failed = false;
  let group: 'bigcap' | 'fast' = 'bigcap';
  let favoritesOnly = false;
  let watchlistOpen = true;
  try { watchlistOpen = localStorage.getItem(watchlistKey) !== 'false'; } catch { /* Default to open. */ }
  let favorites = '';

  function render() {
    const query = search.value.trim().toUpperCase().replace(/[\s/_-]/g, '');
    const saved = favoritesOnly ? state.items() : {};
    const visible = (favoritesOnly ? markets : markets.slice(0, 100)).filter((market) =>
      (query || bigCap.has(market.base) === (group === 'bigcap')) && (!favoritesOnly || saved[`favorite:${market.symbol}`] === true));
    if (group === 'fast' && !query) visible.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
    const rows = visible.filter((market) =>
      market.symbol.includes(query) || pairName(market).replace('/', '').includes(query)
      || market.name.toUpperCase().replace(/\s/g, '').includes(query));
    const focused = list.contains(document.activeElement)
      ? (document.activeElement as HTMLButtonElement).dataset.symbol
      : undefined;
    const fragment = document.createDocumentFragment();
    let nextFocus: HTMLButtonElement | undefined;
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
      badge.textContent = row.base === 'BTC' ? '₿' : row.base.slice(0, 1);
      badge.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      text.textContent = row.base;
      base.append(badge, text);
      base.title = row.name;
      value.textContent = formatPrice(row.price, row.digits);
      difference.textContent = (row.priceChange > 0 ? '+' : '') + formatPrice(row.priceChange, row.digits);
      difference.dataset.direction = direction(row.priceChange);
      change.textContent = percent.format(row.change);
      change.dataset.direction = direction(row.change);
      button.append(base, value, difference, change);
      fragment.append(button);
      if (row.symbol === focused) nextFocus = button;
    }
    list.replaceChildren(fragment);
    nextFocus?.focus({ preventScroll: true });
    summary.textContent = query ? `${rows.length} ผลการค้นหาใน${favoritesOnly ? 'รายการโปรด' : 'ทั้งสองกลุ่ม'}`
      : favoritesOnly ? `${visible.length} คู่โปรดในกลุ่ม`
      : markets.length ? `${visible.length} คู่ · ${group === 'fast' ? 'เรียงตามขนาดการเปลี่ยนแปลง 24 ชม.' : 'เรียงตามมูลค่าซื้อขาย 24 ชม.'}`
        : 'กำลังจัดรายการคู่';
    note.textContent = failed ? 'อัปเดตรายการจาก Binance ไม่ได้'
      : !markets.length ? 'กำลังโหลดรายการจาก Binance…'
        : favoritesOnly && !visible.length ? 'กดดาวที่หัวกราฟเพื่อบันทึกคู่โปรด'
          : !rows.length ? 'ไม่พบคู่ที่ค้นหา' : '';
    note.hidden = !note.textContent;
    retry.hidden = !failed;
  }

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
    const match = results.find(({ dataset }) => dataset.symbol === query || dataset.symbol === `${query}USDT`);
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
    if (favorites !== next) {
      favorites = next;
      if (favoritesOnly) render();
    }
  });
  list.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const symbol = event.target.closest<HTMLButtonElement>('[data-symbol]')?.dataset.symbol;
    const market = symbol && directory?.get(symbol);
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
  function updateVisibility() {
    workspace.classList.toggle('watchlist-collapsed', !mobile.matches && !watchlistOpen);
    slot.hidden = !mobile.matches && !watchlistOpen;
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
  setInterval(() => {
    if (document.visibilityState === 'visible') void refresh();
  }, 120_000);

  return {
    refresh,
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
