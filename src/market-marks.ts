const stockBrands = new Map(Object.entries({
  BRKB: 'berkshirehathaway.com', COIN: 'coinbase.com', QQQ: 'invesco.com', SPY: 'ssga.com',
  IWM: 'ishares.com', SOXX: 'ishares.com', IGV: 'ishares.com', IBIT: 'ishares.com',
  EWY: 'ishares.com', EWJ: 'ishares.com', EWZ: 'ishares.com', EWT: 'ishares.com',
  EWZS: 'ishares.com', EIDO: 'ishares.com', SMH: 'vaneck.com', GDX: 'vaneck.com',
  XLE: 'ssga.com', XBI: 'ssga.com', BITO: 'proshares.com', TQQQ: 'proshares.com',
  SQQQ: 'proshares.com', UVXY: 'proshares.com', TBT: 'proshares.com',
  SOXL: 'direxion.com', SOXS: 'direxion.com', TMF: 'direxion.com', TZA: 'direxion.com',
  SAMSUNG: 'samsung.com', SKHYNIX: 'skhynix.com', HYUNDAI: 'hyundai.com',
  SAMSUNGEM: 'sem.samsung.com', HANMI: 'hanmisemi.com', LGELECTRONICS: 'lg.com', NAVER: 'navercorp.com',
  TENCENT: 'tencent.com', HK0700: 'tencent.com', XIAOMI: 'mi.com', HK1810: 'mi.com',
  POPMART: 'popmart.com', KUAISHOU: 'kuaishou.com', MEITUAN: 'meituan.com', BYD: 'byd.com', HK0992: 'lenovo.com',
  MEDIATEK: 'mediatek.com', FOXCONN: 'foxconn.com', ASE: 'aseglobal.com', UNITREE: 'unitree.com',
}));

export function stockMark(symbol: string, region?: string) {
  const domain = stockBrands.get(symbol);
  if (domain) return issuerMark(domain);
  if (region === 'US' && /^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) {
    return `https://logoapi.sh/ticker/${encodeURIComponent(symbol)}.svg`;
  }
}

export function issuerMark(domain: string) { return `https://logoapi.sh/icon/${domain}.svg`; }

const flagCodes = new Map(Object.entries({ EUR: 'eu', USD: 'us', THB: 'th', JPY: 'jp', GBP: 'gb', CHF: 'ch' }));

export function flagMark(currency: string | undefined) {
  const code = currency && flagCodes.get(currency);
  if (code) return `https://flagcdn.com/40x30/${code}.png`;
}

const metals = new Map(Object.entries({ XAU: '#f8bf49', XAG: '#d2d9e2', XPT: '#b0e0e6', XPD: '#aaa8dc', COPPER: '#e58d5d' }));

export function commodityMark(symbol: string) {
  const metal = metals.get(symbol);
  const barrel = symbol === 'BZ' ? '#86b9ff' : '#eabf73';
  const art = metal
    ? `<path fill="${metal}" d="M12 13h8l2 5H10zm-5 7h8l2 5H5zm10 0h8l2 5H15z"/><path fill="none" stroke="#fff" stroke-opacity=".5" d="M12 14h8M7 21h8m2 0h8"/>`
    : ['CL', 'BZ'].includes(symbol)
      ? `<path fill="${barrel}" d="M9 9a7 3 0 0 1 14 0v14a7 3 0 0 1-14 0z"/><path fill="none" stroke="#17212b" stroke-width="1.7" d="M9 9c0 4 14 4 14 0M9 15c0 4 14 4 14 0M9 20c0 4 14 4 14 0"/>`
      : symbol === 'NATGAS'
        ? '<path fill="#ff9d56" d="M17 5c0 6 8 8 8 14a9 9 0 0 1-18 0c0-4 3-7 5-9 0 3 1 5 2 5 3-3 3-7 3-10z"/><path fill="#ffdb85" d="M16 17c2 3 5 4 5 7a5 5 0 0 1-10 0c0-3 3-4 5-7z"/>'
        : '';
  if (!art) return;
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#17212b"/>${art}</svg>`);
}
