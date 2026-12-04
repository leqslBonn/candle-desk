import { loadDirectory, loadRankedMarkets, type Market, type MarketTicker } from './markets';
import type { DeskState } from './state-store';

const priceFormats = new Map<number, Intl.NumberFormat>();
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
  const allButton = document.getElementById('markets-all')!;
  const favoritesButton = document.getElementById('markets-favorites')!;
  const mobile = matchMedia('(max-width: 980px)');

  let directory: Map<string, Market> | undefined;
  let directoryTime = 0;
  let markets: MarketTicker[] = [];
  let activeSymbol = 'BTCUSDT';
  let loading = false;
  let failed = false;
  let showFavorites = false;
  let favorites = '';

  function render() {
    const query = search.value.trim().toUpperCase().replace(/[\s/_-]/g, '');
    const saved = showFavorites ? state.items() : {};
    const visible = showFavorites
      ? markets.filter((market) => saved[`favorite:${market.symbol}`] === true)
      : markets.slice(0, 100);
    const rows = visible.filter((market) =>
      market.symbol.includes(query) || market.name.toUpperCase().replace(/\s/g, '').includes(query));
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
      button.setAttribute('aria-label', `${row.base}/USDT`);
      button.setAttribute('aria-current', String(row.symbol === activeSymbol));
      const base = document.createElement('span');
      const value = document.createElement('span');
      const change = document.createElement('span');
      base.className = 'market-ticker';
      base.textContent = row.base;
      base.title = row.name;
      value.textContent = formatPrice(row.price, row.digits);
      change.textContent = percent.format(row.change);
      change.dataset.direction = direction(row.change);
      button.append(base, value, change);
      fragment.append(button);
      if (row.symbol === focused) nextFocus = button;
    }
    list.replaceChildren(fragment);
    nextFocus?.focus({ preventScroll: true });
    summary.textContent = markets.length
      ? `${visible.length} คู่ · เรียงตามมูลค่าซื้อขาย 24 ชม.`
      : 'เรียงตามมูลค่าซื้อขาย 24 ชม.';
    note.textContent = failed ? 'อัปเดตรายการจาก Binance ไม่ได้'
      : !markets.length ? 'กำลังโหลดรายการจาก Binance…'
        : showFavorites && !visible.length ? 'กดดาวที่หัวกราฟเพื่อบันทึกคู่โปรด'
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
  function setFilter(favorite: boolean) {
    showFavorites = favorite;
    allButton.setAttribute('aria-pressed', String(!favorite));
    favoritesButton.setAttribute('aria-pressed', String(favorite));
    list.scrollTop = 0;
    render();
  }
  allButton.addEventListener('click', () => setFilter(false));
  favoritesButton.addEventListener('click', () => setFilter(true));
  state.subscribe(() => {
    const next = Object.keys(state.items()).filter((key) => key.startsWith('favorite:')).sort().join(',');
    if (favorites !== next) {
      favorites = next;
      if (showFavorites) render();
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
  trigger.addEventListener('click', () => {
    dialog.append(panel);
    dialog.showModal();
    close.focus();
  });
  close.addEventListener('click', () => dialog.close());
  mobile.addEventListener('change', () => {
    if (!mobile.matches) {
      if (dialog.open) dialog.close();
      slot.append(panel);
    }
  });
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
