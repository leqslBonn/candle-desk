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

/**
 * Whether price moved through the alert level between two observations. `low` and `high` are the
 * extremes seen since the previous observation, so a wick between two samples still counts.
 */
export function crossedRange(previous: number, low: number, high: number, alert: Pick<PriceAlert, 'direction' | 'price'>) {
  return alert.direction === 'up'
    ? previous < alert.price && high >= alert.price
    : previous > alert.price && low <= alert.price;
}

/** The side an alert should watch, given the current price: above it crosses up, below it crosses down. */
export function expectedDirection(current: number, target: number): PriceAlert['direction'] | undefined {
  return target > current ? 'up' : target < current ? 'down' : undefined;
}

interface CandleRange { time: number; high: number; low: number }

function chime() {
  try {
    const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const gain = context.createGain();
    gain.connect(context.destination);
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    // Two short rising tones, quiet enough not to startle.
    [880, 1320].forEach((frequency, index) => {
      const start = context.currentTime + index * 0.18;
      const tone = context.createOscillator();
      tone.type = 'sine';
      tone.frequency.value = frequency;
      tone.connect(gain);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      tone.start(start);
      tone.stop(start + 0.17);
    });
    setTimeout(() => void context.close(), 800);
  } catch { /* Sound is optional. */ }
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
  const ranges = new Map<string, CandleRange>();
  let pageTitle = '';
  let titleTimer: ReturnType<typeof setInterval> | undefined;
  let confirmSide = '';
  const noticeText = document.createElement('span');
  const noticeClose = document.createElement('button');
  noticeClose.type = 'button';
  noticeClose.className = 'alert-notice-close';
  noticeClose.textContent = '×';
  noticeClose.setAttribute('aria-label', uiText('ปิดข้อความแจ้งเตือน', "Dismiss alert message"));
  noticeClose.addEventListener('click', () => { notice.hidden = true; stopTitle(); });
  notice.replaceChildren(noticeText, noticeClose);

  function stopTitle() {
    if (titleTimer) clearInterval(titleTimer);
    titleTimer = undefined;
    if (pageTitle) document.title = pageTitle;
    pageTitle = '';
  }
  function flashTitle(text: string) {
    stopTitle();
    if (!document.hidden) return;
    pageTitle = document.title;
    let on = false;
    titleTimer = setInterval(() => { on = !on; document.title = on ? `🔔 ${text}` : pageTitle; }, 1_000);
  }
  function announce(text: string, sound = true) {
    noticeText.textContent = text;
    notice.hidden = false;
    if (sound) chime();
    flashTitle(text);
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      try { new Notification('Candle Wolf', { body: text, icon: '/wolf-icon-192.png', tag: 'candle-wolf-alert' }); } catch { /* Some browsers allow notifications only from a service worker. */ }
    }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) stopTitle(); });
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

  function update(symbol: string, latest: number, streamed = false, candle?: CandleRange) {
    if (!Number.isFinite(latest) || latest <= 0) return;
    if (streamed) liveAt.set(symbol, Date.now());
    const previous = prices.get(symbol);
    prices.set(symbol, latest);
    // A higher high or lower low on the same candle happened between two updates: count that wick too.
    const seen = ranges.get(symbol);
    const sameCandle = candle && seen?.time === candle.time;
    const high = sameCandle && candle.high > seen.high ? candle.high : latest;
    const low = sameCandle && candle.low < seen.low ? candle.low : latest;
    if (candle) ranges.set(symbol, { time: candle.time, high: candle.high, low: candle.low });
    if (previous === undefined) return;
    const matched = alerts().filter(([, rule]) => !rule.firedAt && !announced.has(rule.id)
      && rule.symbol === symbol && crossedRange(previous, Math.min(low, latest), Math.max(high, latest), rule));
    if (!matched.length) return;
    for (const [key, rule] of matched) {
      announced.add(rule.id);
      desk.write(key, { ...rule, firedAt: Date.now(), source: 'live' });
    }
    const thresholds = matched.map(([, rule]) => rule.price).join(', ');
    announce(uiText(`${symbol} ข้ามระดับราคา ${thresholds} USDT`, `${symbol} crossed the ${thresholds} USDT price level.`));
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
    confirmSide = '';
    const current = prices.get(market().symbol);
    if (current !== undefined && !price.value) price.value = String(current);
    dialog.showModal();
    draw();
  });
  price.addEventListener('input', () => {
    const current = prices.get(market().symbol);
    const side = current === undefined ? undefined : expectedDirection(current, Number(price.value));
    if (side && Number(price.value) > 0) direction.value = side;
    confirmSide = '';
  });
  direction.addEventListener('change', () => { confirmSide = ''; });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = Number(price.value);
    if (!Number.isFinite(value) || value <= 0) return;
    if (alerts().length >= 50) {
      feedback.textContent = uiText('เก็บได้สูงสุด 50 รายการ ลบรายการเดิมก่อนเพิ่ม', "You can save up to 50 alerts. Delete one before adding another.");
      return;
    }
    const symbol = market().symbol;
    const side = direction.value === 'down' ? 'down' : 'up';
    const current = prices.get(symbol);
    const expected = current === undefined ? undefined : expectedDirection(current, value);
    const key = `${symbol}:${side}:${value}`;
    if (current !== undefined && expected !== side && confirmSide !== key) {
      // Allowed (wait for a dip, then a rise), but usually a mistake: ask once.
      confirmSide = key;
      const now = current.toLocaleString('en-US', { maximumFractionDigits: 15 });
      feedback.textContent = expected === undefined
        ? uiText(`ราคานี้เท่ากับราคาปัจจุบัน ${now} กดเพิ่มอีกครั้งถ้าต้องการตั้งแบบนี้`, `This equals the current price, ${now}. Add again to keep it.`)
        : side === 'up'
          ? uiText(`ราคานี้ต่ำกว่าราคาปัจจุบัน ${now} ปกติควรเลือก “ข้ามลง” กดเพิ่มอีกครั้งถ้าต้องการ “ข้ามขึ้น” จริง`, `This is below the current price, ${now}, so “crosses below” is usual. Add again to keep “crosses above”.`)
          : uiText(`ราคานี้สูงกว่าราคาปัจจุบัน ${now} ปกติควรเลือก “ข้ามขึ้น” กดเพิ่มอีกครั้งถ้าต้องการ “ข้ามลง” จริง`, `This is above the current price, ${now}, so “crosses above” is usual. Add again to keep “crosses below”.`);
      return;
    }
    confirmSide = '';
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission().catch(() => undefined);
    const id = crypto.randomUUID();
    desk.write(`alert:${symbol}:${id}`, {
      id, symbol, direction: side,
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
        announce(uiText('พบย้อนหลัง ', "Historical crossings: ") + result.found.map(({ symbol, price }) => `${symbol} ${price.toLocaleString('en-US', { maximumFractionDigits: 15 })}`).join(' · '), false);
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
