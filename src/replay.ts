import { uiText } from './language';
import type { IChartApi } from 'lightweight-charts';
import type { Candle } from './binance';

export function bindReplay(chart: IChartApi, live: () => readonly Candle[], callbacks: {
  render(candles: readonly Candle[]): void;
  step(candle: Candle): void;
  resume(): void;
  selection(active: boolean): void;
  lastIsOpen?(): boolean;
}) {
  const controls = document.getElementById('replay-controls')!;
  const toggle = document.querySelector<HTMLButtonElement>('#replay-toggle')!;
  const status = document.getElementById('replay-status')!;
  const play = document.querySelector<HTMLButtonElement>('#replay-play')!;
  const step = document.querySelector<HTMLButtonElement>('#replay-step')!;
  const previous = document.querySelector<HTMLButtonElement>('#replay-previous')!;
  const restart = document.querySelector<HTMLButtonElement>('#replay-restart')!;
  const speed = document.querySelector<HTMLSelectElement>('#replay-speed')!;
  const stop = document.querySelector<HTMLButtonElement>('#replay-stop')!;
  let mode: 'live' | 'pick' | 'replay' = 'live';
  let cursor = -1;
  let start = -1;
  let saved: Candle[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;

  function paint() {
    const complete = mode === 'replay' && cursor >= saved.length - 1;
    controls.hidden = mode === 'live';
    toggle.setAttribute('aria-pressed', String(mode !== 'live'));
    play.disabled = step.disabled = mode !== 'replay' || complete;
    previous.disabled = restart.disabled = mode !== 'replay' || cursor <= start;
    play.textContent = timer === undefined ? uiText('เล่น', "Play") : uiText('หยุดชั่วคราว', "Pause");
    status.textContent = mode === 'pick' ? uiText('เลือกแท่งที่จะเริ่มเล่น', "Choose the starting bar")
      : complete ? uiText('ถึงแท่งสุดท้ายแล้ว', "Last bar reached") : uiText(`เล่นย้อนหลัง · แท่งที่ ${cursor - start + 1}`, `Replay · Bar ${cursor - start + 1}`);
  }
  function pause() {
    clearInterval(timer);
    timer = undefined;
    paint();
  }
  function advance() {
    const next = saved[cursor + 1];
    if (!next) { pause(); return; }
    cursor++;
    callbacks.step(next);
    if (cursor >= saved.length - 1) pause();
    else paint();
  }
  function startTimer() {
    timer = setInterval(advance, Number(speed.value));
    paint();
  }
  function rewind(to: number) {
    if (mode !== 'replay' || to < start || to >= cursor) return;
    cursor = to;
    pause();
    callbacks.render(saved.slice(0, cursor + 1));
  }
  function exit(restore = true) {
    const wasReplay = mode === 'replay';
    mode = 'live';
    saved = [];
    cursor = start = -1;
    callbacks.selection(false);
    pause();
    if (wasReplay && restore) callbacks.resume();
  }
  chart.subscribeClick(({ time: selected, paneIndex }) => {
    if (mode !== 'pick' || typeof selected !== 'number' || (paneIndex !== undefined && paneIndex !== 0)) return;
    const rows = live();
    const index = rows.findIndex(({ time }) => time === selected);
    if (index < 0 || index >= rows.length - 1) {
      status.textContent = uiText('เลือกแท่งก่อนแท่งล่าสุด', "Choose a candle before the latest bar.");
      return;
    }
    saved = callbacks.lastIsOpen?.() === false ? [...rows] : rows.slice(0, -1);
    cursor = start = index;
    mode = 'replay';
    callbacks.selection(false);
    callbacks.render(saved.slice(0, index + 1));
    paint();
  });
  toggle.addEventListener('click', () => {
    if (mode !== 'live') { exit(); return; }
    if (live().length < 3) return;
    mode = 'pick';
    callbacks.selection(true);
    paint();
  });
  stop.addEventListener('click', () => exit());
  previous.addEventListener('click', () => rewind(cursor - 1));
  restart.addEventListener('click', () => rewind(start));
  step.addEventListener('click', () => { pause(); advance(); });
  play.addEventListener('click', () => { if (timer === undefined) startTimer(); else pause(); });
  speed.addEventListener('change', () => { if (timer !== undefined) { pause(); startTimer(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  return { exit, active: () => mode === 'replay' };
}
