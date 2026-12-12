import { uiText } from './language';
import type { DeskState } from './state-store';
import { isSavedLayout, type SavedLayout } from './state-schema';

const prefix = 'layout:';
type Workspace = Omit<SavedLayout, 'layoutId' | 'name'>;

export function bindLayouts(desk: DeskState, workspace: { current(): Workspace; apply(value: SavedLayout): boolean }) {
  const dialog = document.querySelector<HTMLDialogElement>('#layouts-dialog')!;
  const select = document.querySelector<HTMLSelectElement>('#layout-select')!;
  const name = document.querySelector<HTMLInputElement>('#layout-name')!;
  const form = document.querySelector<HTMLFormElement>('#layout-form')!;
  const apply = document.querySelector<HTMLButtonElement>('#layout-apply')!;
  const remove = document.querySelector<HTMLButtonElement>('#layout-remove')!;
  const status = document.getElementById('layout-status')!;

  function list() {
    return Object.entries(desk.items()).flatMap(([key, value]) => key.startsWith(prefix) && isSavedLayout(value) ? [value] : []);
  }

  function render(preferred = select.value) {
    if (!dialog.open) return;
    const layouts = list();
    select.replaceChildren(...(layouts.length
      ? layouts.map(({ name, symbol, interval, layoutId }) => new Option(`${name} · ${symbol} ${interval}`, layoutId))
      : [new Option(uiText('ยังไม่มี Layout ที่บันทึก', "No saved layouts yet"), '')]));
    if (layouts.some(({ layoutId }) => layoutId === preferred)) select.value = preferred;
    apply.disabled = remove.disabled = select.disabled = !select.value;
  }

  document.getElementById('layouts-open')!.addEventListener('click', () => {
    status.textContent = '';
    dialog.showModal();
    render();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = name.value.trim();
    if (!title) { name.focus(); return; }
    const existing = list().find((entry) => entry.name.toLowerCase() === title.toLowerCase());
    const layoutId = existing?.layoutId ?? crypto.randomUUID();
    desk.write(prefix + layoutId, { ...workspace.current(), layoutId, name: title });
    render(layoutId);
    name.value = '';
    status.textContent = uiText(`บันทึก Layout ${title} แล้ว`, `Saved layout ${title}.`);
  });
  apply.addEventListener('click', () => {
    const layout = list().find(({ layoutId }) => layoutId === select.value);
    if (!layout) return;
    if (workspace.apply(layout)) dialog.close();
    else status.textContent = uiText('ยังเปิดคู่ใน Layout นี้ไม่ได้ ลองรอข้อมูลตลาดแล้วเปิดใหม่', "This layout's symbol is unavailable. Wait for market data and try again.");
  });
  remove.addEventListener('click', () => {
    if (!select.value) return;
    desk.write(prefix + select.value, null);
    status.textContent = uiText('ลบ Layout แล้ว', "Layout deleted");
  });
  desk.subscribe(() => render());
}
