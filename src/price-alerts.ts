import { uiText } from './language';
import { fetchMarketData, type Market } from './markets';
import { isPriceAlert, type PriceAlert } from './state-schema';
import type { DeskState } from './state-store';
import { loadAlertMarketData, type AlertMarketData, type AlertRange } from './alert-market-data';

interface AlertCheck {
  found: { symbol: string; price: number }[];
  checked: number;
  unavailable: string[];
}

function requestAlertCheck(options: { plan: true } | { market_data: AlertMarketData }) {
  return fetch('/api/alerts/check', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options), signal: AbortSignal.timeout(10_000),
  });
}

export function crossed(previous: number, latest: number, alert: Pick<PriceAlert, 'direction' | 'price'>) {
  return alert.direction === 'up'
    ? previous < alert.price && latest >= alert.price
    : previous > alert.price && latest <= alert.price;
}

export function bindPriceAlerts(desk: DeskState, market: () => Market) {
  const dialog = document.querySelector<HTMLDialogElement>('#alerts-dialog')!;
  const form = document.querySelector<HTMLFormElement>('#alert-form')!;
  const price = document.querySelector<HTMLInputElement>('#alert-price')!;
  const direction = document.querySelector<HTMLSelectElement>('#alert-direction')!;
  const background = document.querySelector<HTMLInputElement>('#alert-background')!;
  const check = document.querySelector<HTMLButtonElement>('#alert-check')!;
  const notice = document.getElementById('alert-notice')!;
  const list = document.getElementById('alert-list')!;
  const feedback = document.getElementById('alert-feedback')!;
  const prices = new Map<string, number>();
  const liveAt = new Map<string, number>();
  const announced = new Set<string>();
  let polling = false;

  function alerts() { return Object.entries(desk.items()).filter(([, value]) => isPriceAlert(value)) as [string, PriceAlert][]; }
  function draw() {
    if (!dialog.open) return;
    const rows = alerts();
    list.replaceChildren(...rows.map(([key, rule]) => {
      const row = document.createElement('li');
      const label = document.createElement('span');
      const status = rule.source === 'history' ? uiText(' · พบจากการตรวจย้อนหลัง', " · Found in history") : rule.firedAt ? uiText(' · แจ้งแล้ว', " · Triggered")
        : rule.background ? uiText(' · ตรวจย้อนหลังได้', " · Historical checks enabled") : '';
      label.textContent = `${rule.symbol} · ${rule.direction === 'up' ? uiText('ข้ามขึ้น', "crosses above") : uiText('ข้ามลง', "crosses below")} ${rule.price.toLocaleString('en-US', { maximumFractionDigits: 15 })} USDT${status}`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = uiText('ลบ', "Delete");
      remove.setAttribute('aria-label', uiText(`ลบแจ้งเตือน ${rule.symbol} ${rule.price}`, `Delete ${rule.symbol} alert at ${rule.price}`));
      remove.addEventListener('click', () => desk.write(key, null));
      row.append(label, remove);
      return row;
    }));
    if (!rows.length && !feedback.textContent) feedback.textContent = uiText('ยังไม่มีแจ้งเตือน', "No alerts yet");
  }

  function update(symbol: string, latest: number, streamed = false) {
    if (!Number.isFinite(latest) || latest <= 0) return;
    if (streamed) liveAt.set(symbol, Date.now());
    const previous = prices.get(symbol);
    prices.set(symbol, latest);
    if (previous === undefined) return;
    const matched = alerts().filter(([, rule]) => !rule.firedAt && !announced.has(rule.id)
      && rule.symbol === symbol && crossed(previous, latest, rule));
    if (!matched.length) return;
    for (const [key, rule] of matched) {
      announced.add(rule.id);
      desk.write(key, { ...rule, firedAt: Date.now(), source: 'live' });
    }
    const thresholds = matched.map(([, rule]) => rule.price).join(', ');
    notice.textContent = uiText(`${symbol} ข้ามระดับราคา ${thresholds} USDT`, `${symbol} crossed the ${thresholds} USDT price level.`);
    notice.hidden = false;
  }

  async function poll() {
    if (polling || !navigator.onLine) return;
    const symbols = [...new Set(alerts().filter(([, rule]) => !rule.firedAt).map(([, rule]) => rule.symbol))];
    if (!symbols.length) return;
    polling = true;
    try {
      const rows: unknown = await fetchMarketData('ticker/price',
        new URLSearchParams({ symbols: JSON.stringify(symbols.slice(0, 50)) }), AbortSignal.timeout(7_000));
      if (Array.isArray(rows)) for (const row of rows) {
        if (typeof row?.symbol === 'string' && Date.now() - (liveAt.get(row.symbol) ?? 0) > 10_000) {
          update(row.symbol, Number(row.price));
        }
      }
    } catch { /* Retry with the next sample. */ }
    finally { polling = false; }
  }

  document.getElementById('alerts-open')!.addEventListener('click', () => {
    document.getElementById('alert-pair')!.textContent = `${market().base}/USDT`;
    feedback.textContent = '';
    dialog.showModal();
    draw();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = Number(price.value);
    if (!Number.isFinite(value) || value <= 0) return;
    if (alerts().length >= 50) {
      feedback.textContent = uiText('เก็บได้สูงสุด 50 รายการ ลบรายการเดิมก่อนเพิ่ม', "You can save up to 50 alerts. Delete one before adding another.");
      return;
    }
    const symbol = market().symbol;
    const id = crypto.randomUUID();
    desk.write(`alert:${symbol}:${id}`, {
      id, symbol, direction: direction.value === 'down' ? 'down' : 'up',
      price: value, background: background.checked, createdAt: Date.now(),
    });
    price.value = '';
    feedback.textContent = uiText('เพิ่มแจ้งเตือนแล้ว', "Alert added");
    void poll();
  });
  check.addEventListener('click', async () => {
    check.disabled = true;
    feedback.textContent = uiText('กำลังตรวจจากแท่งที่ปิดแล้ว', "Checking closed candles");
    try {
      await desk.sync();
      const response = await requestAlertCheck({ plan: true });
      if (response.status === 401) { feedback.textContent = uiText('ลงชื่อเข้าใช้ก่อนตรวจย้อนหลัง', "Sign in before checking history."); return; }
      if (!response.ok) throw new Error('Alert scan failed');
      const plan: { markets: AlertRange[]; pending: number } = await response.json();
      const result: AlertCheck = { found: [], checked: 0, unavailable: [] };
      for (let start = 0; start < plan.markets.length; start += 4) {
        await Promise.all(plan.markets.slice(start, start + 4).map(async (market) => {
          try {
            const submitted = await requestAlertCheck({ market_data: await loadAlertMarketData(market) });
            if (!submitted.ok) throw new Error('Unable to check market');
            const part: AlertCheck = await submitted.json();
            result.found.push(...part.found);
            result.unavailable.push(...part.unavailable);
            result.checked += part.checked;
          } catch { result.unavailable.push(market.symbol); }
        }));
      }
      const details = result.found.length ? uiText(`พบการข้ามราคา ${result.found.length} รายการ`, `Found ${result.found.length} price crossings`) : uiText('ไม่พบการข้ามราคาใหม่', "No new price crossings");
      feedback.textContent = result.checked ? details : plan.markets.length ? uiText('รอบนี้ยังตรวจราคาไม่สำเร็จ', "The price check could not complete.") : uiText('ยังไม่มีแท่งใหม่สำหรับกฎที่ตรวจย้อนหลัง', "No new candles for historical rules");
      if (result.unavailable.length) feedback.textContent += uiText(` · โหลดข้อมูลไม่ได้ ${result.unavailable.length} คู่`, ` · Could not load ${result.unavailable.length} pairs`);
      if (plan.pending) feedback.textContent += uiText(` · กดตรวจอีกครั้งสำหรับ ${plan.pending} คู่ที่เหลือ`, ` · Run another check for the remaining ${plan.pending} pairs`);
      if (result.found.length) {
        notice.textContent = uiText('พบย้อนหลัง ', "Historical crossings: ") + result.found.map(({ symbol, price }) => `${symbol} ${price.toLocaleString('en-US', { maximumFractionDigits: 15 })}`).join(' · ');
        notice.hidden = false;
      }
      await desk.sync();
    } catch {
      feedback.textContent = uiText('ตรวจย้อนหลังไม่ได้ในตอนนี้ ลองอีกครั้ง', "Could not check history. Try again.");
    } finally {
      check.disabled = false;
    }
  });
  desk.subscribe(draw);
  setInterval(() => void poll(), 15_000);
  window.addEventListener('online', () => void poll());
  return { update };
}
