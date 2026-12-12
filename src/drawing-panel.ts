import { uiText } from './language';
import { drawingColor, extensionLevels, fibLevels } from './drawing-geometry';
import { validFibLevels, type Drawing, type DrawingKind, type DrawingStyle } from './state-schema';

interface DrawingEntry { drawing: Drawing; style?: DrawingStyle }

export function bindDrawingPanel(actions: {
  name(kind: DrawingKind): string;
  list(): DrawingEntry[];
  selected(): string | undefined;
  select(id?: string): void;
  update(style: DrawingStyle): void;
}) {
  const dialog = document.querySelector<HTMLDialogElement>('#drawing-panel')!;
  const list = document.querySelector<HTMLSelectElement>('#drawing-select')!;
  const form = document.querySelector<HTMLFormElement>('#drawing-style-form')!;
  const name = document.querySelector<HTMLInputElement>('#drawing-name')!;
  const color = document.querySelector<HTMLInputElement>('#drawing-color')!;
  const width = document.querySelector<HTMLSelectElement>('#drawing-width')!;
  const pattern = document.querySelector<HTMLSelectElement>('#drawing-pattern')!;
  const fib = document.getElementById('drawing-level-fields')!;
  const levels = document.querySelector<HTMLInputElement>('#drawing-levels')!;
  const lock = document.querySelector<HTMLButtonElement>('#drawing-lock')!;
  const hide = document.querySelector<HTMLButtonElement>('#drawing-hide')!;
  const share = document.querySelector<HTMLButtonElement>('#drawing-share')!;
  const empty = document.getElementById('drawing-panel-empty')!;
  const status = document.getElementById('drawing-form-status')!;
  let selection: DrawingEntry | undefined;
  let dirty = false;

  function defaultLevels(kind: DrawingKind) {
    return kind === 'extension' ? extensionLevels : fibLevels;
  }

  function populate(entry: DrawingEntry) {
    const { drawing, style } = entry;
    name.value = style?.name ?? '';
    color.value = style?.color ?? drawingColor(drawing.kind);
    width.value = style?.width === undefined ? '' : String(style.width);
    pattern.value = style?.pattern ?? '';
    const isFib = drawing.kind === 'fibonacci' || drawing.kind === 'extension';
    fib.hidden = !isFib;
    levels.value = isFib ? (style?.levels ?? defaultLevels(drawing.kind)).join(', ') : '';
  }

  function refresh() {
    if (!dialog.open) return;
    const entries = actions.list();
    const requested = actions.selected() ?? list.value;
    const next = entries.find(({ drawing }) => drawing.id === requested) ?? entries[0];
    const options = entries.map(({ drawing, style }, index) => {
      const label = style?.name || `${actions.name(drawing.kind)} · ${index + 1}`;
      return new Option(label + (style?.hidden ? uiText(' · ซ่อน', " · Hidden") : '') + (style?.locked ? uiText(' · ล็อก', " · Locked") : ''), drawing.id);
    });
    list.replaceChildren(...options);
    list.disabled = !next;
    form.hidden = !next;
    empty.hidden = Boolean(next);
    if (!next) { selection = undefined; dirty = false; return; }
    list.value = next.drawing.id;
    if (!dirty || selection?.drawing.id !== next.drawing.id) {
      populate(next);
      dirty = false;
    }
    lock.setAttribute('aria-pressed', String(next.style?.locked === true));
    hide.setAttribute('aria-pressed', String(next.style?.hidden === true));
    share.setAttribute('aria-pressed', String(next.style?.shared === true));
    selection = next;
  }

  document.getElementById('drawing-panel-open')!.addEventListener('click', () => {
    status.textContent = '';
    dirty = false;
    dialog.showModal();
    refresh();
    list.focus();
  });
  list.addEventListener('change', () => {
    dirty = false;
    status.textContent = '';
    actions.select(list.value);
  });
  form.addEventListener('input', () => { dirty = true; status.textContent = ''; });
  lock.addEventListener('click', () => {
    if (selection) actions.update({ drawingId: selection.drawing.id, ...selection.style, locked: !selection.style?.locked });
  });
  hide.addEventListener('click', () => {
    if (selection) actions.update({ drawingId: selection.drawing.id, ...selection.style, hidden: !selection.style?.hidden });
  });
  share.addEventListener('click', () => {
    if (selection) actions.update({ drawingId: selection.drawing.id, ...selection.style, shared: !selection.style?.shared });
  });
  document.getElementById('drawing-level-default')!.addEventListener('click', () => {
    if (!selection) return;
    levels.value = defaultLevels(selection.drawing.kind).join(', ');
    dirty = true;
    status.textContent = '';
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!selection) return;
    const next: DrawingStyle = {
      drawingId: selection.drawing.id, ...selection.style, name: name.value.trim(), color: color.value,
      pattern: pattern.value ? pattern.value as DrawingStyle['pattern'] : undefined,
      width: width.value ? Number(width.value) : undefined,
    };
    if (!fib.hidden) {
      const ratios = levels.value.trim().split(/[\s,]+/).filter(Boolean)
        .map((item) => item.endsWith('%') ? Number(item.slice(0, -1)) / 100 : Number(item));
      if (!validFibLevels(ratios)) {
        status.textContent = uiText('ใส่ระดับที่ไม่ซ้ำ 1–16 ค่า เช่น 0, 0.5, 61.8%, 1', "Enter 1–16 distinct levels, such as 0, 0.5, 61.8%, 1.");
        levels.focus();
        return;
      }
      next.levels = ratios;
    }
    dirty = false;
    actions.select(next.drawingId);
    actions.update(next);
    status.textContent = uiText('บันทึกรูปแบบแล้ว', "Style saved");
  });
  return { refresh };
}
