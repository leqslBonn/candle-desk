import { uiText } from './language';
import { isFutures, isFuturesSymbol, loadDirectory, loadRankedMarkets, type Market, type MarketTicker } from './markets';
import { loadFuturesDirectory, loadFuturesTickers, stockRows, type FuturesAsset, type StockGroup } from './futures-markets';
import { forexMarkets, pairName } from './fx-markets';
import type { DeskState } from './state-store';
import { isWatchlistOrder, type WatchlistOrder } from './state-schema';
import { coinLogoEvents, setMarketLogo } from './coin-logos';
import { isRatio, parseRatioQuery, ratioDigits, ratioLegs, ratioMarket, type RatioMarket } from './ratio';
import { capMarket, searchCaps } from './market-cap';
import { isThai, searchThai, thaiBoard, thaiMarket } from './thai-markets';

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
const sectionKey = 'candle-desk.market-section.v1';
const stockGroupKey = 'candle-desk.stock-group.v1';
const watchlistSortKey = 'candle-desk.watchlist-sort.v1';
const orderKey = 'watchlist:config';
type Group = keyof WatchlistOrder;
const groupNames: Record<Group, string> = { bigcap: 'Big Cap', fast: uiText('ซิ่ง', "Movers") };
/** Crypto, stocks and commodities never share one list: each section has its own rows, search and filters. */
type Section = 'crypto' | FuturesAsset;
const sections: Section[] = ['crypto', 'stock', 'commodity'];
const sortLabels = {
  base: uiText('ชื่อย่อ', 'symbol'),
  price: uiText('ราคา', 'price'),
  priceChange: uiText('ส่วนต่างราคา 24 ชม.', '24h price change'),
  change: uiText('เปอร์เซ็นต์เปลี่ยนแปลง 24 ชม.', '24h percentage change'),
};
type SortColumn = keyof typeof sortLabels;
type SortDirection = 'ascending' | 'descending';
type WatchlistSort = { column: SortColumn; direction: SortDirection };
const marketSymbols = new Intl.Collator('en', { numeric: true });
const sectionText: Record<Section, { title: string; column: string; search: string; label: string; noun: string }> = {
  crypto: { title: uiText('ตลาดคริปโต', "Crypto market"), column: uiText('คู่ USDT', "USDT pair"), search: uiText('ค้นหา เช่น ETH, SOL หรือ ETH/BTC', "Search e.g. ETH, SOL, or ETH/BTC"), label: uiText('คริปโต', "Crypto"), noun: uiText('คู่', "pairs") },
  stock: { title: uiText('หุ้น · Binance Futures', "Stocks · Binance Futures"), column: uiText('หุ้น · Perp', "Stock · Perp"), search: uiText('ค้นหาหุ้น เช่น NVDA, AAPL หรือ QQQ', "Search stocks e.g. NVDA, AAPL, or QQQ"), label: uiText('หุ้น', "Stocks"), noun: uiText('ตัว', "markets") },
  commodity: { title: uiText('ทอง น้ำมัน และโลหะ', "Gold, oil, and metals"), column: uiText('สินค้า · Perp', "Commodity · Perp"), search: uiText('ค้นหา เช่น XAU หรือ CL', "Search e.g. XAU or CL"), label: uiText('ทอง·น้ำมัน', "Gold & Oil"), noun: uiText('ตัว', "markets") },
};
const stockGroupText: Record<StockGroup, string> = {
  tech: uiText('หุ้นเทคโนโลยีรายใหญ่', "Major technology stocks"), etf: uiText('ETF และกองทุนดัชนี', "ETFs and index funds"), all: uiText('เรียงตามมูลค่าซื้อขาย 24 ชม.', "Sorted by 24h trading value"),
};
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
  const sortButtons = document.querySelectorAll<HTMLButtonElement>('#market-columns [data-market-sort]');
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
  const title = document.getElementById('markets-title')!;
  const columnName = document.getElementById('market-column-name')!;
  const elsewhere = document.querySelector<HTMLButtonElement>('#markets-elsewhere')!;
  const editButton = document.getElementById('watchlist-edit')!;
  const sectionButtons = new Map(sections.map((name) => [name, document.getElementById(`section-${name}`)!]));
  const stockButtons = new Map((['tech', 'etf', 'all'] as const).map((name) => [name, document.getElementById(`markets-stock-${name}`)!]));
  const workspace = document.querySelector<HTMLElement>('main.workspace')!;
  const mobile = matchMedia('(max-width: 980px)');

  let directory: Map<string, Market> | undefined;
  let directoryTime = 0;
  let markets: MarketTicker[] = [];
  let futuresDirectory: Map<string, Market> | undefined;
  let futuresDirectoryTime = 0;
  let futuresMarkets: MarketTicker[] = [];
  let futuresFailed = false;
  let futuresLoading = false;
  let section: Section = 'crypto';
  const sorts = new Map<Section, WatchlistSort>();
  let stockGroup: StockGroup = 'tech';
  try {
    const savedSection = localStorage.getItem(sectionKey);
    if (sections.includes(savedSection as Section)) section = savedSection as Section;
    const savedGroup = localStorage.getItem(stockGroupKey);
    if (savedGroup === 'tech' || savedGroup === 'etf' || savedGroup === 'all') stockGroup = savedGroup;
  } catch { /* Start with crypto. */ }
  try {
    for (const name of sections) {
      const [column, direction] = localStorage.getItem(`${watchlistSortKey}.${name}`)?.split(':') ?? [];
      if (Object.hasOwn(sortLabels, column ?? '') && (direction === 'ascending' || direction === 'descending')) {
        sorts.set(name, { column: column as SortColumn, direction });
      }
    }
  } catch { /* Keep the default order when storage is unavailable. */ }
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
    return (isFuturesSymbol(symbol) ? futuresMarkets : markets).find((market) => market.symbol === symbol)?.price;
  }

  function ratioPrice(first: Market, second: Market) {
    const top = tickerPrice(first.symbol);
    const bottom = tickerPrice(second.symbol);
    return top && bottom ? top / bottom : undefined;
  }

  /** A ratio leg: a spot pair, or a stock or commodity contract when no spot pair has that name. */
  function lookupLeg(leg: string) {
    if (isFuturesSymbol(leg)) return futuresDirectory?.get(leg);
    return directory?.get(leg) ?? futuresDirectory?.get(`${leg}.P`);
  }

  /** Which section a market lives in; a ratio follows its first leg. */
  function sectionOf(market: Market): Section {
    const lead = isRatio(market) ? market.legs[0] : market;
    return lead.asset ?? (isThai(lead) ? 'stock' : 'crypto');
  }

  function resolveRatio(legs: readonly [string, string]): RatioMarket | undefined {
    const first = lookupLeg(legs[0]);
    const second = lookupLeg(legs[1]);
    if (!first || !second) return;
    return ratioMarket(first, second, ratioPrice(first, second));
  }

  function resolve(symbol: string): Market | undefined {
    // Ratio keys first: `NVDAUSDT.P/QQQUSDT.P` also ends with `.P`.
    const legs = ratioLegs(symbol);
    if (legs) return resolveRatio(legs);
    if (isFuturesSymbol(symbol)) return futuresDirectory?.get(symbol);
    const thai = thaiMarket(symbol);
    if (thai) return thai;
    const cap = capMarket(symbol);
    return cap?.symbol === symbol ? cap : directory?.get(symbol);
  }

  /** A ratio or market cap row, which has no Binance 24h ticker of its own. */
  function derivedRow(market: Market) {
    const button = document.createElement('button');
    button.className = 'market-row ratio-row';
    button.type = 'button';
    button.dataset.symbol = market.symbol;
    button.setAttribute('aria-label', isRatio(market) ? uiText(`อัตราส่วน ${pairName(market)}`, `${pairName(market)} ratio`) : market.name);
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
    setMarketLogo(badge, market);
    name.append(badge, text);
    kind.className = 'ratio-kind';
    if (isRatio(market)) {
      text.textContent = pairName(market);
      const ratio = ratioPrice(...market.legs);
      value.textContent = ratio === undefined ? '—' : formatPrice(ratio, ratioDigits(ratio));
      value.title = uiText(`${market.name} จากราคาล่าสุด`, `${market.name} based on the latest prices`);
      kind.textContent = 'Ratio';
      kind.title = market.legs.some(isFutures) ? uiText('คำนวณจากราคาบน Binance Spot และ Futures', "Calculated from Binance Spot and Futures prices") : uiText('คำนวณจากสองคู่ USDT บน Binance Spot', "Calculated from two Binance Spot USDT pairs");
    } else if (isThai(market)) {
      text.textContent = market.base;
      value.textContent = uiText('หุ้นไทย', "Thai stock");
      value.title = market.name;
      kind.textContent = thaiBoard(market);
      kind.title = uiText('Yahoo Finance · ช้าประมาณ 15 นาที', "Yahoo Finance · Delayed about 15 minutes");
    } else {
      text.textContent = market.symbol;
      value.textContent = uiText('มูลค่าตลาด', "Market cap");
      value.title = market.name;
      kind.textContent = 'Cap';
      kind.title = uiText('เก็บจาก CoinGecko ทุกเหรียญที่ติดตาม', "Collected from tracked CoinGecko coins");
    }
    button.append(name, value, kind);
    return button;
  }

  /** Favorite ratios and market caps for the open section; ratios follow their first leg. */
  function favoriteDerived() {
    return Object.keys(state.items()).flatMap((key) => {
      const market = key.startsWith('favorite:') ? resolve(key.slice(9)) : undefined;
      return market?.source && !isFutures(market) && sectionOf(market) === section ? [market] : [];
    });
  }

  function tickerRow(row: MarketTicker) {
    const button = document.createElement('button');
    button.className = 'market-row';
    button.type = 'button';
    button.dataset.symbol = row.symbol;
    button.setAttribute('aria-label', isFutures(row) ? `${row.base} ${row.name}` : pairName(row));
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
    setMarketLogo(badge, row);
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
    return button;
  }

  function sortDirectionText(column: SortColumn, direction: SortDirection) {
    if (column === 'base') return direction === 'ascending' ? uiText('ก → ฮ / A → Z', 'A → Z') : uiText('ฮ → ก / Z → A', 'Z → A');
    return direction === 'ascending' ? uiText('น้อยไปมาก', 'low to high') : uiText('มากไปน้อย', 'high to low');
  }

  function nextSortDirection(column: SortColumn): SortDirection {
    const sort = sorts.get(section);
    if (sort?.column === column) return sort.direction === 'ascending' ? 'descending' : 'ascending';
    return column === 'base' ? 'ascending' : 'descending';
  }

  function sortSummary() {
    const sort = sorts.get(section);
    if (!sort) return;
    return uiText(`เรียงตาม${sortLabels[sort.column]} ${sortDirectionText(sort.column, sort.direction)}`,
      `Sorted by ${sortLabels[sort.column]} (${sortDirectionText(sort.column, sort.direction)})`);
  }

  function renderRows(tickers: MarketTicker[], derived: Market[]) {
    const sort = sorts.get(section);
    const rows: (Market | MarketTicker)[] = [...derived, ...tickers];
    if (sort) {
      const { column, direction } = sort;
      const sign = direction === 'ascending' ? 1 : -1;
      if (column === 'base') {
        rows.sort((a, b) => sign * marketSymbols.compare(a.base, b.base));
      } else {
        const values = new Map<Market, number>();
        for (const market of rows) {
          const value = 'price' in market ? market[column]
            : column === 'price' && isRatio(market) ? ratioPrice(...market.legs) : undefined;
          if (value !== undefined) values.set(market, value);
        }
        rows.sort((a, b) => {
          const first = values.get(a);
          const second = values.get(b);
          if (first === undefined) return second === undefined ? 0 : 1;
          if (second === undefined) return -1;
          return sign * (first - second);
        });
      }
    }

    const focused = list.contains(document.activeElement)
      ? (document.activeElement as HTMLButtonElement).dataset.symbol
      : undefined;
    const fragment = document.createDocumentFragment();
    let nextFocus: HTMLButtonElement | undefined;
    for (const row of rows) {
      const button = 'price' in row ? tickerRow(row) : derivedRow(row);
      fragment.append(button);
      if (row.symbol === focused) nextFocus = button;
    }
    list.replaceChildren(fragment);
    nextFocus?.focus({ preventScroll: true });
  }

  function normalized(value: string) {
    return value.trim().toUpperCase().replace(/[\s/_-]/g, '');
  }

  function matches(market: Market, query: string) {
    return market.symbol.includes(query) || pairName(market).replace('/', '').includes(query)
      || market.name.toUpperCase().replace(/\s/g, '').includes(query);
  }

  function futuresPool(asset: FuturesAsset) {
    if (futuresMarkets.length) return futuresMarkets.filter((market) => market.asset === asset);
    return [];
  }

  function exact(market: Market, query: string) {
    return market.base === query || market.symbol === query || market.symbol === `${query}USDT`;
  }

  /** What a query finds in each other section, to offer a switch instead of mixing lists. */
  function otherMatches(query: string) {
    const found = new Map<Section, { count: number; exact: boolean }>();
    if (!query) return found;
    const tally = (rows: readonly Market[]) => {
      const hits = rows.filter((market) => matches(market, query));
      return { count: hits.length, exact: hits.some((market) => exact(market, query)) };
    };
    if (section !== 'crypto') found.set('crypto', tally(markets));
    for (const asset of ['stock', 'commodity'] as const) {
      if (asset === section || !futuresDirectory) continue;
      const hit = tally([...Array.from(futuresDirectory.values()).filter((market) => market.asset === asset)]);
      if (asset === 'stock') {
        const thai = searchThai(query);
        hit.count += thai.length;
        hit.exact ||= thai.some((market) => market.base === query);
      }
      found.set(asset, hit);
    }
    return found;
  }

  /** Offers another section when this one finds nothing, or when only the other has the exact ticker (NVDA). */
  function paintElsewhere(query: string, rows: readonly Market[]) {
    const exactHere = rows.some((market) => exact(market, query));
    const options = Array.from(otherMatches(query)).filter(([, hit]) => hit.count > 0 && (!rows.length || (hit.exact && !exactHere)));
    const best = options.find(([, hit]) => hit.exact) ?? options[0];
    elsewhere.hidden = !best;
    if (best) {
      elsewhere.dataset.section = best[0];
      elsewhere.textContent = uiText(`พบใน${sectionText[best[0]].label} ${best[1].count} รายการ`, `${best[1].count} results in ${sectionText[best[0]].label}`);
    }
  }

  function renderFutures(asset: FuturesAsset) {
    const query = normalized(search.value);
    const items = state.items();
    const pool = futuresPool(asset);
    const favoritesPool = favoritesOnly ? pool.filter((market) => items[`favorite:${market.symbol}`] === true) : pool;
    const visible = query || favoritesOnly || asset !== 'stock' ? favoritesPool : stockRows(pool, stockGroup);
    const rows = query ? visible.filter((market) => matches(market, query)) : visible;
    const typedRatio = parseRatioQuery(search.value);
    const searchedRatio = typedRatio && resolveRatio(typedRatio);
    const ratios: Market[] = searchedRatio ? [searchedRatio] : favoritesOnly && !query ? favoriteDerived()
      : asset === 'stock' && query ? searchThai(query).filter((market) => !favoritesOnly || items[`favorite:${market.symbol}`] === true).slice(0, 50) : [];
    renderRows(rows, ratios);
    const text = sectionText[asset];
    const ordering = sortSummary() ?? (asset === 'stock' ? stockGroupText[stockGroup] : stockGroupText.all);
    summary.textContent = searchedRatio ? uiText(`อัตราส่วน ${searchedRatio.name}`, `${searchedRatio.name} ratio`)
      : query ? uiText(`${rows.length + ratios.length} ผลการค้นหาใน${favoritesOnly ? uiText('รายการโปรด', "Favorites") : text.label}`, `${rows.length + ratios.length} search results in ${favoritesOnly ? uiText('รายการโปรด', "Favorites") : text.label}`)
      : favoritesOnly ? uiText(`${rows.length + ratios.length} ${text.noun}โปรด`, `${rows.length + ratios.length} favorite ${text.noun}`)
        : pool.length ? uiText(`${rows.length} ${text.noun} · ${ordering} · ราคา Perp`, `${rows.length} ${text.noun} · ${ordering} · Perpetual prices`)
          : uiText('กำลังจัดรายการ', "Preparing markets…");
    summary.classList.toggle('is-searching', Boolean(query));
    note.textContent = futuresFailed && !pool.length ? uiText('อัปเดตรายการจาก Binance Futures ไม่ได้', "Could not refresh the Binance Futures watchlist.")
      : !pool.length ? uiText('กำลังโหลดรายการจาก Binance Futures…', "Loading markets from Binance Futures…")
        : favoritesOnly && !rows.length && !ratios.length && !query ? uiText('กดดาวที่หัวกราฟเพื่อบันทึกตัวโปรด', "Use the star above the chart to save a favorite.")
          : !rows.length && !ratios.length ? (search.value.includes('/') ? uiText('ไม่พบอัตราส่วนนี้ ลองพิมพ์แบบ NVDA/QQQ', "Ratio not found. Try NVDA/QQQ.") : uiText('ไม่พบในหมวดนี้', "No matches in this category")) : '';
    note.hidden = !note.textContent;
    retry.hidden = !futuresFailed;
    paintElsewhere(query, [...rows, ...ratios]);
  }

  function render() {
    const sort = sorts.get(section);
    for (const button of sortButtons) {
      const column = button.dataset.marketSort as SortColumn;
      const active = sort?.column === column;
      const label = uiText(`เรียงตาม${sortLabels[column]}`, `Sort by ${sortLabels[column]}`);
      button.title = `${label} · ${sortDirectionText(column, nextSortDirection(column))}`;
      button.setAttribute('aria-label', active ? `${label} · ${sortDirectionText(column, sort.direction)}` : label);
      button.setAttribute('aria-pressed', String(active));
      button.querySelector('.market-sort-arrow')!.textContent = active ? (sort.direction === 'ascending' ? '↑' : '↓') : '↕';
    }
    if (section !== 'crypto') {
      renderFutures(section);
      return;
    }
    const query = search.value.trim().toUpperCase().replace(/[\s/_-]/g, '');
    const typedRatio = parseRatioQuery(search.value);
    const saved = order();
    const visible = getRows(saved, query ? undefined : group, favoritesOnly);
    const rows = visible.filter((market) =>
      market.symbol.includes(query) || pairName(market).replace('/', '').includes(query)
      || market.name.toUpperCase().replace(/\s/g, '').includes(query));
    const searchedRatio = typedRatio && resolveRatio(typedRatio);
    const ratios: Market[] = searchedRatio ? [searchedRatio] : query ? searchCaps(query) : favoritesOnly ? favoriteDerived() : [];
    renderRows(rows, ratios);
    const ordering = sortSummary() ?? (saved[group].length ? uiText('จัดลำดับเอง', 'Custom order')
      : group === 'fast' ? uiText('เรียงตามขนาดการเปลี่ยนแปลง 24 ชม.', 'Sorted by 24h price change') : stockGroupText.all);
    summary.textContent = searchedRatio ? uiText(`อัตราส่วน ${pairName(searchedRatio)} · ${rows.length} คู่ที่ตรงด้วย`, `${pairName(searchedRatio)} ratio · ${rows.length} other matching pairs`)
      : query ? uiText(`${rows.length + ratios.length} ผลการค้นหาใน${favoritesOnly ? uiText('รายการโปรด', "Favorites") : uiText('คริปโต', "Crypto")}`, `${rows.length + ratios.length} search results in ${favoritesOnly ? uiText('รายการโปรด', "Favorites") : uiText('คริปโต', "Crypto")}`)
      : favoritesOnly ? uiText(`${visible.length + ratios.length} คู่โปรดในกลุ่ม`, `${visible.length + ratios.length} favorites in this group`)
      : markets.length ? uiText(`${visible.length} คู่ · ${ordering}`, `${visible.length} pairs · ${ordering}`)
        : uiText('กำลังจัดรายการคู่', "Preparing pairs…");
    summary.classList.toggle('is-searching', Boolean(query));
    note.textContent = failed ? uiText('อัปเดตรายการจาก Binance ไม่ได้', "Could not refresh the Binance watchlist.")
      : !markets.length ? uiText('กำลังโหลดรายการจาก Binance…', "Loading pairs from Binance…")
        : favoritesOnly && !visible.length && !ratios.length ? uiText('กดดาวที่หัวกราฟเพื่อบันทึกคู่โปรด', "Use the star above the chart to save a favorite.")
          : !rows.length && !ratios.length
            ? search.value.includes('/') ? uiText('ไม่พบอัตราส่วนนี้ ลองพิมพ์แบบ ETH/BTC (ทั้งสองขาต้องมีคู่ USDT)', "Ratio not found. Try ETH/BTC. Both assets need a USDT pair.") : uiText('ไม่พบคู่ที่ค้นหา', "No matching pairs")
            : '';
    note.hidden = !note.textContent;
    retry.hidden = !failed;
    paintElsewhere(query, [...rows, ...ratios]);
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
    move.textContent = uiText(`ย้ายไป ${groupNames[otherGroup()]}`, `Move to ${groupNames[otherGroup()]}`);
  }

  function saveOrder(next: WatchlistOrder, message: string) {
    if (next.bigcap.length + next.fast.length > 200) {
      editorStatus.textContent = uiText('รายการที่จัดเองเต็มแล้ว', "The custom list is full.");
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
    saveOrder({ ...saved, [group]: [...rows, ...saved[group].filter((symbol) => !orderForGroup.has(symbol))] }, uiText('บันทึกลำดับแล้ว', "Order saved"));
  }

  document.getElementById('watchlist-edit')!.addEventListener('click', () => {
    document.getElementById('watchlist-editor-title')!.textContent = uiText(`จัดรายการ ${groupNames[group]}`, `Manage ${groupNames[group]}`);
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
      [next]: [...saved[next], pair] }, uiText(`ย้าย ${pair} ไป ${groupNames[next]} แล้ว`, `Moved ${pair} to ${groupNames[next]}.`));
  });

  /** Stock and commodity contracts: the directory always (URLs and favorites need it), prices only while shown. */
  async function refreshFutures() {
    if (futuresLoading || !navigator.onLine) return;
    futuresLoading = true;
    try {
      if (!futuresDirectory || Date.now() - futuresDirectoryTime > 15 * 60_000) {
        futuresDirectory = await loadFuturesDirectory();
        futuresDirectoryTime = Date.now();
      }
      if (section !== 'crypto') futuresMarkets = await loadFuturesTickers(futuresDirectory);
      futuresFailed = false;
    } catch {
      futuresFailed = true;
    } finally {
      futuresLoading = false;
      if (section !== 'crypto') render();
    }
  }

  async function refresh() {
    const futures = refreshFutures();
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
        // A stock or commodity in the page URL resolves through the futures directory.
        await futures;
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

  for (const button of sortButtons) {
    button.addEventListener('click', () => {
      const column = button.dataset.marketSort as SortColumn;
      const direction = nextSortDirection(column);
      sorts.set(section, { column, direction });
      try { localStorage.setItem(`${watchlistSortKey}.${section}`, `${column}:${direction}`); }
      catch { /* Keep the sort for this session. */ }
      list.scrollTop = 0;
      render();
    });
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
    const typedRatio = parseRatioQuery(search.value);
    const ratio = typedRatio && (resolveRatio(typedRatio)?.symbol ?? typedRatio.join('/'));
    const match = results.find(({ dataset }) => dataset.symbol === ratio || dataset.symbol === query
      || dataset.symbol === `${query}USDT` || dataset.symbol === `${query}USDT.P`)
      ?? results.find(({ dataset }) => dataset.symbol?.replace('-', '') === `${query}.BK`);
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
  function paintSection() {
    const text = sectionText[section];
    for (const [name, button] of sectionButtons) button.setAttribute('aria-pressed', String(name === section));
    for (const [name, button] of stockButtons) {
      button.hidden = section !== 'stock';
      button.setAttribute('aria-pressed', String(name === stockGroup));
    }
    bigCapButton.hidden = fastButton.hidden = section !== 'crypto';
    editButton.hidden = section !== 'crypto';
    title.textContent = text.title;
    columnName.textContent = text.column;
    search.placeholder = text.search;
    search.setAttribute('aria-label', section === 'crypto' ? uiText('ค้นหาคู่คริปโต หรือพิมพ์อัตราส่วน เช่น ETH/BTC', "Search crypto pairs or type a ratio such as ETH/BTC") : uiText(`ค้นหาใน${text.label}`, `Search ${text.label}`));
    list.setAttribute('aria-label', uiText(`รายการ${text.label}`, `${text.label} watchlist`));
    favoritesButton.title = uiText(`เฉพาะตัวโปรดใน${text.label}`, `Favorites in ${text.label} only`);
  }
  function setSection(next: Section, keepQuery = false) {
    section = next;
    try { localStorage.setItem(sectionKey, next); } catch { /* Keep the section for this session. */ }
    if (!keepQuery) search.value = '';
    list.scrollTop = 0;
    paintSection();
    render();
    if (next !== 'crypto' && !futuresMarkets.length) void refreshFutures();
  }
  for (const [name, button] of sectionButtons) button.addEventListener('click', () => setSection(name));
  for (const [name, button] of stockButtons) {
    button.addEventListener('click', () => {
      stockGroup = name;
      try { localStorage.setItem(stockGroupKey, name); } catch { /* Keep the group for this session. */ }
      search.value = '';
      list.scrollTop = 0;
      paintSection();
      render();
    });
  }
  elsewhere.addEventListener('click', () => {
    const next = elsewhere.dataset.section as Section | undefined;
    if (next && sections.includes(next)) setSection(next, true);
    search.focus();
  });
  paintSection();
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
      const badge = document.createElement('span');
      badge.className = 'ticker-monogram';
      badge.setAttribute('aria-hidden', 'true');
      setMarketLogo(badge, market);
      button.append(badge, pairName(market));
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
    size.title = wide ? uiText('ย่อรายการเหรียญ', "Collapse watchlist") : uiText('ขยายตารางเหรียญ', "Expand watchlist");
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
      if (market && badge) setMarketLogo(badge, market);
    }
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') void refresh();
  }, 120_000);

  return {
    refresh,
    /** A directory pair or a canonical ratio key such as `ETHUSDT/BTCUSDT`. */
    resolve,
    /** A spot pair first, then a stock or commodity contract: `QQQ` finds `QQQUSDT.P`. */
    find(query: string) {
      const symbol = query.trim().toUpperCase().replace(/[\s/_-]/g, '');
      if (isFuturesSymbol(symbol)) return futuresDirectory?.get(symbol);
      const pair = symbol.endsWith('USDT') ? symbol : `${symbol}USDT`;
      return directory?.get(pair) ?? futuresDirectory?.get(`${pair}.P`);
    },
    /** Top crypto pairs, then the curated tech stocks, ETFs and commodities, for quick pick lists. */
    ranked(): Market[] {
      const futures = futuresDirectory ? Array.from(futuresDirectory.values()) : [];
      const stocks = futures.filter((market) => market.asset === 'stock') as MarketTicker[];
      return [...markets.slice(0, 100), ...stockRows(stocks, 'tech'), ...stockRows(stocks, 'etf'),
        ...futures.filter((market) => market.asset === 'commodity')];
    },
    select(symbol: string) {
      activeSymbol = symbol;
      for (const button of list.querySelectorAll<HTMLButtonElement>('[data-symbol]')) {
        button.setAttribute('aria-current', String(button.dataset.symbol === activeSymbol));
      }
    },
  };
}
