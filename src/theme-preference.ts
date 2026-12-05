const storageKey = 'candle-desk.theme.v1';

export function bindTheme(button: HTMLButtonElement, onChange?: () => void) {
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
    onChange?.();
  });
}
