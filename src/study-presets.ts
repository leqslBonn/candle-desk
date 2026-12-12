import { uiText } from './language';
import { isStudyPreset, type StudySetup, type StudyPreset } from './state-schema';
import type { DeskState } from './state-store';

const prefix = 'study-preset:';

export function bindStudyPresets(desk: DeskState, actions: {
  setup(): StudySetup;
  applySetup(value: StudySetup): void;
}) {
  const dialog = document.querySelector<HTMLDialogElement>('#study-dialog')!;
  const search = document.querySelector<HTMLInputElement>('#study-search')!;
  const filters = dialog.querySelectorAll<HTMLLabelElement>('label:has(> input[id^="study-"][type="checkbox"])');
  const btcStudies = document.getElementById('btc-onchain-studies')!;
  const empty = document.getElementById('study-search-empty')!;
  const name = document.querySelector<HTMLInputElement>('#study-preset-name')!;
  const select = document.querySelector<HTMLSelectElement>('#study-preset-select')!;
  const form = document.querySelector<HTMLFormElement>('#study-preset-form')!;
  const apply = document.querySelector<HTMLButtonElement>('#study-preset-apply')!;
  const remove = document.querySelector<HTMLButtonElement>('#study-preset-delete')!;
  const status = document.getElementById('study-preset-status')!;

  function filter() {
    const query = search.value.trim().toLowerCase();
    let count = 0;
    for (const row of filters) {
      const panelId = row.querySelector('input[aria-controls]')?.getAttribute('aria-controls');
      const match = row.textContent.toLowerCase().includes(query);
      row.hidden = !match;
      if (match && !row.closest('[hidden]')) count++;
      if (panelId) document.getElementById(panelId)?.classList.toggle('study-filter-hidden', !match);
    }
    btcStudies.classList.toggle('study-filter-hidden', !btcStudies.querySelector('label:not([hidden])'));
    empty.hidden = count > 0;
  }

  function presets() {
    return Object.entries(desk.items()).flatMap(([key, value]) =>
      key.startsWith(prefix) && isStudyPreset(value) ? [value] : []);
  }

  function render(preferred = select.value) {
    if (!dialog.open) return;
    const entries = presets();
    select.replaceChildren(...(entries.length
      ? entries.map((preset) => new Option(preset.name, preset.presetId))
      : [new Option(uiText('ยังไม่มีชุดที่บันทึก', "No saved presets yet"), '')]));
    if (entries.some((preset) => preset.presetId === preferred)) select.value = preferred;
    select.disabled = apply.disabled = remove.disabled = !select.value;
  }

  document.getElementById('study-options')!.addEventListener('click', () => {
    search.value = '';
    filter();
    status.textContent = '';
    render();
  });
  search.addEventListener('input', filter);
  select.addEventListener('change', () => { status.textContent = ''; });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = name.value.trim();
    if (!title) { name.focus(); return; }
    const existing = presets().find((item) => item.name.toLowerCase() === title.toLowerCase());
    const preset: StudyPreset = { ...actions.setup(), presetId: existing?.presetId ?? crypto.randomUUID(), name: title };
    desk.write(prefix + preset.presetId, preset);
    render(preset.presetId);
    name.value = '';
    status.textContent = uiText(`บันทึกชุด ${title} แล้ว`, `Saved preset ${title}.`);
  });
  apply.addEventListener('click', () => {
    const preset = presets().find((item) => item.presetId === select.value);
    if (!preset) return;
    actions.applySetup(preset);
    status.textContent = uiText(`ใช้ชุด ${preset.name} แล้ว`, `Applied preset ${preset.name}.`);
  });
  remove.addEventListener('click', () => {
    if (!select.value) return;
    desk.write(prefix + select.value, null);
    status.textContent = uiText('ลบชุดแล้ว', "Preset deleted");
  });
  desk.subscribe(() => render());
}
