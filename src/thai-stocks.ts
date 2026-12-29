import { setMarketLogo } from './coin-logos';
import type { Market } from './markets';
import { searchThai, thaiBoard } from './thai-markets';

export function bindThaiStocks(onSelect: (market: Market) => void) {
  const button = document.querySelector<HTMLButtonElement>('#markets-thai-stocks')!;
  const dialog = document.querySelector<HTMLDialogElement>('#thai-stocks-dialog')!;
  const search = document.querySelector<HTMLInputElement>('#thai-stock-search')!;
  const list = document.getElementById('thai-stock-list')!;
  const empty = document.getElementById('thai-stock-empty')!;
  // About 900 rows: each is built the first time it is shown.
  const rows = new Map<Market, HTMLButtonElement>();

  function rowFor(market: Market) {
    const built = rows.get(market);
    if (built) return built;
    const row = document.createElement('button');
    const badge = document.createElement('span');
    const name = document.createElement('span');
    const ticker = document.createElement('strong');
    const board = document.createElement('span');
    row.type = 'button';
    row.className = 'thai-stock-row';
    badge.className = 'ticker-monogram';
    badge.setAttribute('aria-hidden', 'true');
    setMarketLogo(badge, market);
    ticker.textContent = market.base;
    name.append(ticker, market.name);
    board.className = 'thai-board';
    board.textContent = thaiBoard(market);
    row.append(badge, name, board);
    row.addEventListener('click', () => { onSelect(market); dialog.close(); });
    rows.set(market, row);
    return row;
  }

  function filter() {
    const found = searchThai(search.value);
    list.replaceChildren(...found.map(rowFor));
    list.scrollTop = 0;
    empty.hidden = found.length > 0;
    return found;
  }

  search.addEventListener('input', filter);
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    if (!search.value.trim()) return;
    const [first] = filter();
    if (first) rowFor(first).click();
  });
  button.addEventListener('click', () => {
    const parentDialog = button.closest('dialog');
    if (parentDialog?.open) parentDialog.close();
    search.value = '';
    filter();
    dialog.showModal();
  });
}
