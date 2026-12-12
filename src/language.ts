const storageKey = 'candle-wolf.language.v1';
type Language = 'th' | 'en';

function preferredLanguage(): Language {
  try { return globalThis.localStorage?.getItem(storageKey) === 'en' ? 'en' : 'th'; }
  catch { return 'th'; }
}

export const language = preferredLanguage();
export const dateLocale = language === 'en' ? 'en-GB' : 'th-TH-u-ca-gregory';

export function uiText(thai: string, english: string) {
  return language === 'en' ? english : thai;
}

export function switchLanguage() {
  try { localStorage.setItem(storageKey, language === 'en' ? 'th' : 'en'); }
  catch { return; }
  location.reload();
}
