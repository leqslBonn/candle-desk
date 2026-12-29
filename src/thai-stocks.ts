import { setMarketLogo } from './coin-logos';
import type { Market } from './markets';
import { thaiMarkets } from './thai-markets';

export function bindThaiStocks(onSelect: (market: Market) => void) {
  const button = document.querySelector<HTMLButtonElement>('#markets-thai-stocks')!;
  const dialog = document.querySelector<HTMLDialogElement>('#thai-stocks-dialog')!;
  const search = document.querySelector<HTMLInputElement>('#thai-stock-search')!;
  const list = document.getElementById('thai-stock-list')!;
  const empty = document.getElementById('thai-stock-empty')!;
  const rows = thaiMarkets.map((market) => {
    const row = document.createElement('button');
    const badge = document.createElement('span');
    const name = document.createElement('span');
    const ticker = document.createElement('strong');
    row.type = 'button';
    row.className = 'thai-stock-row';
    badge.className = 'ticker-monogram';
    badge.setAttribute('aria-hidden', 'true');
    setMarketLogo(badge, market);
    ticker.textContent = market.base;
    name.append(ticker, market.name);
    row.append(badge, name);
    row.addEventListener('click', () => { onSelect(market); dialog.close(); });
    return { row, label: `${market.base} ${market.name}`.toLowerCase() };
  });

  function filter() {
    const term = search.value.trim().toLowerCase();
    let visible = 0;
    for (const { row, label } of rows) {
      row.hidden = !label.includes(term);
      if (!row.hidden) visible++;
    }
    empty.hidden = visible > 0;
  }

  list.append(...rows.map(({ row }) => row));
  search.addEventListener('input', filter);
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    const term = search.value.trim().toLowerCase();
    const exact = rows.find(({ label }) => label.startsWith(`${term} `));
    const visible = rows.filter(({ row }) => !row.hidden);
    (exact ?? (visible.length === 1 ? visible[0] : undefined))?.row.click();
  });
  button.addEventListener('click', () => {
    const parentDialog = button.closest('dialog');
    if (parentDialog?.open) parentDialog.close();
    search.value = '';
    filter();
    dialog.showModal();
  });
}
