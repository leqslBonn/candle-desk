import { ColorType, type ChartOptions, type DeepPartial } from 'lightweight-charts';

const storageKey = 'candle-desk.theme.v1';

export const chartColors = {
  up: '#089981',
  down: '#f23645',
  upVolume: '#08998166',
  downVolume: '#f2364566',
  blue: '#4787d1',
  gold: '#a77424',
  violet: '#9763bf',
  teal: '#158b7d',
} as const;

export function chartAppearance(): DeepPartial<ChartOptions> {
  const styles = getComputedStyle(document.documentElement);
  const color = (name: string) => styles.getPropertyValue(name).trim();
  const borderColor = color('--rule');
  const grid = { color: color('--chart-grid') };
  const crosshair = { color: color('--chart-crosshair'), labelBackgroundColor: color('--chart-crosshair-label') };
  return {
    layout: {
      background: { type: ColorType.Solid, color: color('--chart-bg') },
      textColor: color('--muted'),
      panes: { separatorColor: borderColor, separatorHoverColor: color('--border-strong') },
    },
    grid: { vertLines: grid, horzLines: grid },
    rightPriceScale: { borderColor },
    timeScale: { borderColor },
    crosshair: { vertLine: crosshair, horzLine: crosshair },
  };
}

export function bindTheme(button: HTMLButtonElement, onChange: () => void) {
  const root = document.documentElement;
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const sun = button.querySelector('.theme-sun')!;
  const moon = button.querySelector('.theme-moon')!;

  function apply(light: boolean) {
    root.dataset.theme = light ? 'light' : 'dark';
    button.setAttribute('aria-pressed', String(light));
    sun.toggleAttribute('hidden', light);
    moon.toggleAttribute('hidden', !light);
    if (themeColor) themeColor.content = getComputedStyle(root).getPropertyValue('--page').trim();
  }

  try { apply(localStorage.getItem(storageKey) === 'light'); }
  catch { apply(false); }
  button.addEventListener('click', () => {
    apply(root.dataset.theme !== 'light');
    try { localStorage.setItem(storageKey, root.dataset.theme!); }
    catch { /* The theme still applies for this session. */ }
    onChange();
  });
}
