import { uiText } from './language';
const svg = 'http://www.w3.org/2000/svg';
const icons = {
  settings: 'M6 1.8v1.4M6 8.8v1.4M1.8 6h1.4M8.8 6h1.4M3 3l1 1m4 4 1 1M9 3 8 4M4 8 3 9M7.6 6a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 0 1 3.2 0Z',
  remove: 'm3 3 6 6m0-6-6 6',
};

function iconButton(kind: keyof typeof icons, label: string, run: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `readout-action readout-${kind}`;
  button.title = label;
  button.setAttribute('aria-label', label);
  const icon = document.createElementNS(svg, 'svg');
  icon.setAttribute('viewBox', '0 0 12 12');
  icon.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg, 'path');
  path.setAttribute('d', icons[kind]);
  icon.append(path);
  button.append(icon);
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    run();
  });
  return button;
}

/** Settings and remove buttons that show while the pointer or focus is on a readout line, like TradingView's legend. */
export function readoutActions(label: string, actions: { settings: () => void; remove: () => void }) {
  const wrap = document.createElement('span');
  wrap.className = 'readout-actions';
  wrap.append(iconButton('settings', uiText(`ตั้งค่า ${label}`, `Configure ${label}`), actions.settings), iconButton('remove', uiText(`เอา ${label} ออก`, `Remove ${label}`), actions.remove));
  return wrap;
}

/** Opens the indicator dialog, focused on the study's own control. */
export function openStudySettings(focusId?: string) {
  document.getElementById('study-options')?.click();
  if (focusId) document.getElementById(focusId)?.focus();
}

/** Unticks study boxes in the indicator dialog so each module's own change handler removes its study. */
export function removeStudies(...ids: string[]) {
  for (const id of ids) {
    const input = document.getElementById(id);
    if (!(input instanceof HTMLInputElement)) continue;
    input.checked = false;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

/** Adds the buttons to readouts whose element stays put while their values repaint. */
export function bindStaticReadoutActions() {
  const rows: [id: string, label: string, studies: string[], focus?: string][] = [
    ['ema-values', 'EMA', ['study-ema']],
    ['rsi-values', 'RSI', ['study-rsi']],
    ['mvrv-legend', 'MVRV', ['study-mvrv']],
    ['btc-cost-legend', uiText('ต้นทุน BTC', "BTC cost basis"), ['study-btc-mean', 'study-btc-sth', 'study-btc-lth']],
    ['treasury-cost-legend', uiText('ต้นทุน Strategy / ETF', 'Strategy / ETF cost basis'),
      ['study-treasury-strategy', 'study-treasury-etf', 'study-treasury-ibit', 'study-treasury-fbtc', 'study-treasury-gbtc']],
    ['volume-profile-legend', 'Volume Profile', ['study-vp'], 'vp-rows'],
  ];
  for (const [id, label, studies, focus] of rows) {
    document.getElementById(id)?.append(readoutActions(label, {
      settings: () => openStudySettings(focus ?? studies[0]),
      remove: () => removeStudies(...studies),
    }));
  }
}
