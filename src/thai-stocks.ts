import { setIssuerLogo } from './coin-logos';

// SET-listed companies. Each domain identifies the issuer rather than an unrelated ticker with the same name.
const thaiStocks = [
  ['PTT', 'ปตท.', 'pttplc.com'], ['AOT', 'ท่าอากาศยานไทย', 'airportthai.co.th'],
  ['ADVANC', 'แอดวานซ์ อินโฟร์ เซอร์วิส', 'ais.co.th'], ['DELTA', 'เดลต้า อีเลคโทรนิคส์ (ประเทศไทย)', 'deltathailand.com'],
  ['CPALL', 'ซีพี ออลล์', 'cpall.co.th'], ['CPAXT', 'ซีพี แอ็กซ์ตร้า', 'cpaxtra.com'],
  ['KBANK', 'ธนาคารกสิกรไทย', 'kasikornbank.com'], ['BBL', 'ธนาคารกรุงเทพ', 'bangkokbank.com'],
  ['KTB', 'ธนาคารกรุงไทย', 'krungthai.com'], ['SCB', 'เอสซีบี เอกซ์', 'scbx.com'],
  ['BAY', 'ธนาคารกรุงศรีอยุธยา', 'krungsri.com'], ['BDMS', 'กรุงเทพดุสิตเวชการ', 'bdms.co.th'],
  ['BH', 'โรงพยาบาลบำรุงราษฎร์', 'bumrungrad.com'], ['GULF', 'กัลฟ์ ดีเวลลอปเมนท์', 'gulf.co.th'],
  ['PTTEP', 'ปตท. สำรวจและผลิตปิโตรเลียม', 'pttep.com'], ['OR', 'ปตท. น้ำมันและการค้าปลีก', 'pttor.com'],
  ['SCC', 'ปูนซิเมนต์ไทย', 'scg.com'], ['TRUE', 'ทรู คอร์ปอเรชั่น', 'truecorp.co.th'],
  ['CPN', 'เซ็นทรัลพัฒนา', 'centralpattana.co.th'], ['CRC', 'เซ็นทรัล รีเทล', 'centralretail.com'],
  ['MINT', 'ไมเนอร์ อินเตอร์เนชั่นแนล', 'minor.com'], ['CPF', 'เจริญโภคภัณฑ์อาหาร', 'cpfworldwide.com'],
  ['GPSC', 'โกลบอล เพาเวอร์ ซินเนอร์ยี่', 'gpscgroup.com'], ['TOP', 'ไทยออยล์', 'thaioilgroup.com'],
] as const;

const officialMarks = new Map(Object.entries({
  SCB: 'https://www.scbx.com/wp-content/uploads/2023/06/apple-touch-icon.webp',
  BAY: 'https://www.krungsri.com/getmedia/88619fad-764b-4582-b053-4b3acc50026f/logo-krungsri-m.webp?ext=.webp',
  SCC: 'https://www.scg.com/icon/favicon.ico',
  CPN: 'https://www.centralpattana.co.th/storage/favicon-cpn.jpg',
  CRC: 'https://www.centralretail.com/storage/favicon-app.png',
  TOP: 'https://thaioilwebsite.s3.ap-southeast-1.amazonaws.com/wp-content/uploads/2025/10/30101948/cropped-Thaioil-Logo-1.jpg',
}));

export function bindThaiStocks() {
  const button = document.querySelector<HTMLButtonElement>('#markets-thai-stocks')!;
  const dialog = document.querySelector<HTMLDialogElement>('#thai-stocks-dialog')!;
  const search = document.querySelector<HTMLInputElement>('#thai-stock-search')!;
  const list = document.getElementById('thai-stock-list')!;
  const empty = document.getElementById('thai-stock-empty')!;
  const rows = thaiStocks.map(([symbol, company, domain]) => {
    const link = document.createElement('a');
    const badge = document.createElement('span');
    const name = document.createElement('span');
    const ticker = document.createElement('strong');
    const external = document.createElement('span');
    const url = new URL('https://www.tradingview.com/chart/');
    url.searchParams.set('symbol', `SET:${symbol}`);
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = 'thai-stock-row';
    badge.className = 'ticker-monogram';
    badge.setAttribute('aria-hidden', 'true');
    setIssuerLogo(badge, domain, symbol[0], officialMarks.get(symbol));
    ticker.textContent = symbol;
    name.append(ticker, company);
    external.textContent = '↗';
    external.setAttribute('aria-hidden', 'true');
    link.append(badge, name, external);
    return { link, label: `${symbol} ${company}`.toLowerCase() };
  });

  function filter() {
    const term = search.value.trim().toLowerCase();
    let visible = 0;
    for (const { link, label } of rows) {
      link.hidden = !label.includes(term);
      if (!link.hidden) visible++;
    }
    empty.hidden = visible > 0;
  }

  list.append(...rows.map(({ link }) => link));
  search.addEventListener('input', filter);
  button.addEventListener('click', () => {
    const parentDialog = button.closest('dialog');
    if (parentDialog?.open) parentDialog.close();
    search.value = '';
    filter();
    dialog.showModal();
  });
}
