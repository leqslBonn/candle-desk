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
  const speed = document.querySelector<HTMLSelectElement>('#replay-speed')!;
  const stop = document.querySelector<HTMLButtonElement>('#replay-stop')!;
  let mode: 'live' | 'pick' | 'replay' = 'live';
  let time: number | undefined;
  let saved: Candle[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;

  function nextIndex() { return saved.findIndex((row) => time !== undefined && row.time > time); }
  function paint() {
    const complete = mode === 'replay' && nextIndex() < 0;
    controls.hidden = mode === 'live';
    toggle.setAttribute('aria-pressed', String(mode !== 'live'));
    play.disabled = step.disabled = mode !== 'replay' || complete;
    play.textContent = timer === undefined ? 'เล่น' : 'หยุดชั่วคราว';
    status.textContent = mode === 'pick' ? 'เลือกแท่งที่จะเริ่มเล่น'
      : complete ? 'ถึงแท่งสุดท้ายแล้ว' : 'กำลังดูข้อมูลย้อนหลัง';
  }
  function pause() {
    clearInterval(timer);
    timer = undefined;
    paint();
  }
  function advance() {
    const next = saved[nextIndex()];
    if (!next) { pause(); return; }
    time = next.time;
    callbacks.step(next);
    if (nextIndex() < 0) pause();
    else paint();
  }
  function startTimer() {
    timer = setInterval(advance, Number(speed.value));
    paint();
  }
  function exit(restore = true) {
    const wasReplay = mode === 'replay';
    mode = 'live';
    saved = [];
    time = undefined;
    callbacks.selection(false);
    pause();
    if (wasReplay && restore) callbacks.resume();
  }
  chart.subscribeClick(({ time: selected, paneIndex }) => {
    if (mode !== 'pick' || typeof selected !== 'number' || (paneIndex !== undefined && paneIndex !== 0)) return;
    const rows = live();
    const index = rows.findIndex(({ time }) => time === selected);
    if (index < 0 || index >= rows.length - 1) {
      status.textContent = 'เลือกแท่งก่อนแท่งล่าสุด';
      return;
    }
    saved = callbacks.lastIsOpen?.() === false ? [...rows] : rows.slice(0, -1);
    time = selected;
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
  step.addEventListener('click', () => { pause(); advance(); });
  play.addEventListener('click', () => { if (timer === undefined) startTimer(); else pause(); });
  speed.addEventListener('change', () => { if (timer !== undefined) { pause(); startTimer(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  return { exit, active: () => mode === 'replay' };
}
