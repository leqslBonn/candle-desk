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
const actions = { created: 'สร้าง', edited: 'แก้ไข', deleted: 'ลบ' };
const date = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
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
    signIn.textContent = 'เข้าสู่ระบบด้วย Google';
    signOut.href = '/api/auth/signout';
    document.getElementById('account-share-note')!.textContent = 'ข้อมูลที่ซิงก์จะผูกกับบัญชี Google ของแต่ละคน';
    status.textContent = 'เส้น รายการเหรียญ และ Layout ซิงก์เมื่อใช้บัญชี Google เดิม';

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
    name.textContent = signedIn ? (profile?.owner === owner && profile?.email) || 'เข้าสู่ระบบแล้ว'
      : 'ยังไม่ได้เข้าสู่ระบบ';
    signIn.hidden = signedIn;
    signOut.hidden = !signedIn;
    status.textContent = vercel && signedIn && desk.owner !== owner ? 'เข้าสู่ระบบแล้ว กำลังเชื่อมต่อข้อมูลที่บันทึก'
      : desk.status === 'pending' ? 'มีรายการรอซิงก์'
      : signedIn ? 'เส้น รายการเหรียญ และ Layout ผูกกับบัญชีนี้' : 'เข้าสู่ระบบเพื่อใช้ข้อมูลเดิมข้ามเครื่อง';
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
      copied.textContent = 'คัดลอกลิงก์แล้ว';
    } catch {
      share.focus();
      share.select();
      copied.textContent = 'แตะคัดลอกจากช่องลิงก์';
    }
  });

  function historyRow(entry: HistoryEntry) {
    const row = document.createElement('li');
    const text = document.createElement('div');
    const title = document.createElement('strong');
    const detail = document.createElement('span');
    title.textContent = entry.style?.name || drawingNames[entry.drawing.kind];
    detail.textContent = [actions[entry.action], entry.symbol, entry.interval,
      entry.recordedAt === null ? 'ก่อนเริ่มบันทึกเวลา' : date.format(entry.recordedAt)].join(' · ');
    text.append(title, detail);
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.textContent = 'กู้เป็นสำเนา';
    restore.addEventListener('click', () => {
      if (!historyOwner || historyOwner !== desk.owner) return;
      const id = crypto.randomUUID();
      const { drawing, style, symbol, interval } = entry;
      desk.write(`${drawingNamespace(drawing.kind)}:${symbol}:${interval}:${id}`, { ...drawing, id });
      if (style) desk.write(`drawing-style:${symbol}:${interval}:${id}`, { ...style, drawingId: id });
      feedback.textContent = `สร้างสำเนาในกราฟ ${symbol} ${interval} แล้ว`;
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
    if (!owner) { feedback.textContent = 'เข้าสู่ระบบเพื่อเปิดประวัติเส้นของคุณ'; return; }
    feedback.textContent = 'กำลังโหลดประวัติเส้น';
    try {
      const response = await fetch('/api/drawing-history' + (before ? `?before=${before}` : ''), {
        cache: 'no-store', signal: AbortSignal.any([request.signal, AbortSignal.timeout(7_000)]),
      });
      if (!response.ok) throw new Error('Unable to load history');
      const data: { owner: string; entries: HistoryEntry[]; before: number | null } = await response.json();
      if (loader !== request || !history.open) return;
      if (data.owner !== owner || desk.owner !== owner) { list.replaceChildren(); feedback.textContent = 'บัญชีเปลี่ยนแล้ว เปิดประวัติอีกครั้ง'; return; }
      list.append(...data.entries.map(historyRow));
      pageBefore = data.before;
      more.hidden = pageBefore === null;
      feedback.textContent = list.children.length ? 'กู้เป็นสำเนาเพื่อเก็บเส้นเดิมที่กำลังใช้อยู่' : 'ยังไม่มีเส้นที่บันทึก';
    } catch {
      if (!request.signal.aborted) feedback.textContent = 'โหลดประวัติไม่ได้ ลองเปิดอีกครั้ง';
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
