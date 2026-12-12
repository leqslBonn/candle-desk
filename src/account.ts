import { dateLocale, uiText } from './language';
import { drawingNames } from './drawing-geometry';
import { drawingNamespace, type Drawing, type DrawingStyle } from './state-schema';
import type { DeskState } from './state-store';

interface HistoryEntry {
  symbol: string;
  interval: string;
  action: 'created' | 'edited' | 'deleted';
  recordedAt: number | null;
  drawing: Drawing;
  style?: DrawingStyle;
}
const actions = { created: uiText('สร้าง', "Created"), edited: uiText('แก้ไข', "Edited"), deleted: uiText('ลบ', "Delete") };
const date = new Intl.DateTimeFormat(dateLocale, {
  timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short',
});

export function bindAccount(desk: DeskState) {
  const account = document.querySelector<HTMLDialogElement>('#account-dialog')!;
  const name = document.getElementById('account-name')!;
  const status = document.getElementById('account-sync-status')!;
  const signIn = document.querySelector<HTMLAnchorElement>('#account-sign-in')!;
  const signOut = document.querySelector<HTMLAnchorElement>('#account-sign-out')!;
  const share = document.querySelector<HTMLInputElement>('#account-share-link')!;
  const copied = document.getElementById('account-copy-status')!;
  const history = document.querySelector<HTMLDialogElement>('#history-dialog')!;
  const list = document.getElementById('drawing-history-list')!;
  const feedback = document.getElementById('history-status')!;
  const more = document.querySelector<HTMLButtonElement>('#drawing-history-more')!;
  let pageBefore: number | null = null;
  let historyOwner: string | undefined;
  let profile: { owner: string; email: string | null } | undefined;
  let loader: AbortController | undefined;
  let openingGoogle = false;
  const vercel = import.meta.env.MODE === 'vercel';
  if (vercel) {
    signIn.href = '/api/auth/signin';
    signIn.textContent = uiText('เข้าสู่ระบบด้วย Google', "Sign in with Google");
    signOut.href = '/api/auth/signout';
    document.getElementById('account-share-note')!.textContent = uiText('ข้อมูลที่ซิงก์จะผูกกับบัญชี Google ของแต่ละคน', "Synced data belongs to each Google account.");
    status.textContent = uiText('เส้น รายการเหรียญ Layout และอินดิเคเตอร์ซิงก์เมื่อใช้บัญชี Google เดิม', 'Drawings, watchlists, layouts, and indicators sync with the same Google account.');

    signIn.addEventListener('click', async (event) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (openingGoogle) return;
      openingGoogle = true;
      try {
        const response = await fetch('/api/auth/csrf', { cache: 'no-store', signal: AbortSignal.timeout(6_000) });
        if (!response.ok) throw new Error('Cannot start Google sign-in');
        const { csrfToken } = await response.json();
        if (typeof csrfToken !== 'string' || !csrfToken) throw new Error('Missing sign-in token');

        const form = document.createElement('form');
        form.method = 'post';
        form.action = '/api/auth/signin/google';
        form.hidden = true;
        for (const [name, value] of Object.entries({ csrfToken, callbackUrl: location.href })) {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = name;
          input.value = value;
          form.append(input);
        }
        document.body.append(form);
        form.submit();
      } catch {
        location.assign(signIn.href);
      } finally {
        openingGoogle = false;
      }
    });
  }

  function showAccount() {
    if (!account.open) return;
    const owner = vercel && profile ? profile.owner : desk.owner;
    const signedIn = Boolean(owner);
    name.textContent = signedIn ? (profile?.owner === owner && profile?.email) || uiText('เข้าสู่ระบบแล้ว', "Signed in")
      : uiText('ยังไม่ได้เข้าสู่ระบบ', "Signed out");
    signIn.hidden = signedIn;
    signOut.hidden = !signedIn;
    status.textContent = vercel && signedIn && desk.owner !== owner ? uiText('เข้าสู่ระบบแล้ว กำลังเชื่อมต่อข้อมูลที่บันทึก', "Signed in. Connecting to your saved data…")
      : desk.status === 'pending' ? uiText('มีรายการรอซิงก์', "Some changes are waiting to sync.")
      : signedIn ? uiText('เส้น รายการเหรียญ Layout และอินดิเคเตอร์ซิงก์กับบัญชีนี้', 'Drawings, watchlists, layouts, and indicators sync to this account.')
        : uiText('เข้าสู่ระบบเพื่อใช้ข้อมูลเดิมข้ามเครื่อง', 'Sign in to use your saved data across devices.');
  }

  document.getElementById('account-open')!.addEventListener('click', async () => {
    share.value = new URL('/install.html', location.origin).href;
    copied.textContent = '';
    account.showModal();
    showAccount();
    try {
      const response = await fetch('/api/account', { cache: 'no-store', signal: AbortSignal.timeout(6_000) });
      profile = response.ok ? await response.json() : undefined;
      await desk.sync();
      showAccount();
    } catch { /* Keep the state shown by the current verified session. */ }
  });

  signOut.addEventListener('click', () => {
    profile = undefined;
    desk.clearAccount();
  });
  document.getElementById('account-copy-link')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(share.value);
      copied.textContent = uiText('คัดลอกลิงก์แล้ว', "Link copied");
    } catch {
      share.focus();
      share.select();
      copied.textContent = uiText('แตะคัดลอกจากช่องลิงก์', "Select the link and copy it.");
    }
  });

  function historyRow(entry: HistoryEntry) {
    const row = document.createElement('li');
    const text = document.createElement('div');
    const title = document.createElement('strong');
    const detail = document.createElement('span');
    title.textContent = entry.style?.name || drawingNames[entry.drawing.kind];
    detail.textContent = [actions[entry.action], entry.symbol, entry.interval,
      entry.recordedAt === null ? uiText('ก่อนเริ่มบันทึกเวลา', "Before timestamps were recorded") : date.format(entry.recordedAt)].join(' · ');
    text.append(title, detail);
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.textContent = uiText('กู้เป็นสำเนา', "Restore a copy");
    restore.addEventListener('click', () => {
      if (!historyOwner || historyOwner !== desk.owner) return;
      const id = crypto.randomUUID();
      const { drawing, style, symbol, interval } = entry;
      desk.write(`${drawingNamespace(drawing.kind)}:${symbol}:${interval}:${id}`, { ...drawing, id });
      if (style) desk.write(`drawing-style:${symbol}:${interval}:${id}`, { ...style, drawingId: id });
      feedback.textContent = uiText(`สร้างสำเนาในกราฟ ${symbol} ${interval} แล้ว`, `Created a copy on ${symbol} ${interval}.`);
    });
    row.append(text, restore);
    return row;
  }

  async function load(before: number | null) {
    loader?.abort();
    const request = new AbortController();
    loader = request;
    const owner = desk.owner;
    historyOwner = owner;
    if (before === null) list.replaceChildren();
    more.hidden = true;
    if (!owner) { feedback.textContent = uiText('เข้าสู่ระบบเพื่อเปิดประวัติเส้นของคุณ', "Sign in to view your drawing history."); return; }
    feedback.textContent = uiText('กำลังโหลดประวัติเส้น', "Loading drawing history");
    try {
      const response = await fetch('/api/drawing-history' + (before ? `?before=${before}` : ''), {
        cache: 'no-store', signal: AbortSignal.any([request.signal, AbortSignal.timeout(7_000)]),
      });
      if (!response.ok) throw new Error('Unable to load history');
      const data: { owner: string; entries: HistoryEntry[]; before: number | null } = await response.json();
      if (loader !== request || !history.open) return;
      if (data.owner !== owner || desk.owner !== owner) { list.replaceChildren(); feedback.textContent = uiText('บัญชีเปลี่ยนแล้ว เปิดประวัติอีกครั้ง', "The account changed. Reopen drawing history."); return; }
      list.append(...data.entries.map(historyRow));
      pageBefore = data.before;
      more.hidden = pageBefore === null;
      feedback.textContent = list.children.length ? uiText('กู้เป็นสำเนาเพื่อเก็บเส้นเดิมที่กำลังใช้อยู่', "Restore a copy to keep your current drawings.") : uiText('ยังไม่มีเส้นที่บันทึก', "No saved drawings yet");
    } catch {
      if (!request.signal.aborted) feedback.textContent = uiText('โหลดประวัติไม่ได้ ลองเปิดอีกครั้ง', "Could not load history. Open it again to retry.");
    }
  }

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-history-open]')) {
    button.addEventListener('click', () => {
      history.showModal();
      void load(null);
    });
  }
  more.addEventListener('click', () => { if (pageBefore !== null) void load(pageBefore); });
  history.addEventListener('close', () => {
    loader?.abort();
    historyOwner = undefined;
    list.replaceChildren();
  });
  desk.subscribe(() => {
    showAccount();
    if (history.open && historyOwner !== desk.owner) { loader?.abort(); void load(null); }
  });
}
