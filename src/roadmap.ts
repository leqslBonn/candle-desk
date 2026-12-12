import './style.css';
import './roadmap.css';
import { bindTheme } from './theme-preference';
import { bindLanguage } from './language-picker';

bindLanguage(document.querySelector<HTMLButtonElement>('#language-toggle')!);
bindTheme(document.querySelector<HTMLButtonElement>('#theme-toggle')!);

const stages = Array.from(document.querySelectorAll<HTMLElement>('.phase-list > li'));
document.getElementById('roadmap-done')!.textContent = String(stages.filter(({ dataset }) => dataset.status === 'done').length);
document.getElementById('roadmap-total')!.textContent = String(stages.length);
const segments = stages.map(({ dataset }) => {
  const segment = document.createElement('span');
  segment.dataset.status = dataset.status;
  return segment;
});
const meter = document.getElementById('roadmap-meter')!;
meter.style.gridTemplateColumns = `repeat(${stages.length}, 1fr)`;
meter.replaceChildren(...segments);
