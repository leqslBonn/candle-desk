import { uiText } from './language';
import './install.css';
import { bindLanguage } from './language-picker';

bindLanguage(document.querySelector<HTMLButtonElement>('#language-toggle')!);

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' } | void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const button = document.querySelector<HTMLButtonElement>('#install-button')!;
const status = document.getElementById('install-status')!;
const standalone = matchMedia('(display-mode: standalone)');
let prompt: InstallPrompt | undefined;

function showMessage(message: string) {
  status.textContent = message;
  status.hidden = false;
}

function installed() {
  return standalone.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

if (installed()) showMessage(uiText('ตอนนี้เปิด Candle Wolf ในโหมดแอปแล้ว', "Candle Wolf is open in app mode."));
window.addEventListener('beforeinstallprompt', (event) => {
  if (installed()) return;
  event.preventDefault();
  prompt = event as InstallPrompt;
  button.hidden = false;
});
button.addEventListener('click', async () => {
  if (!prompt) return;
  const current = prompt;
  prompt = undefined;
  button.hidden = true;
  try {
    const result = await current.prompt();
    const { outcome } = result ?? await current.userChoice;
    showMessage(outcome === 'accepted' ? uiText('ใช้ไอคอน Candle Wolf บนหน้าจอหลักเพื่อเปิดกราฟ', "Use the Candle Wolf home screen icon to open the chart.")
      : uiText('ติดตั้งอีกครั้งได้จากเมนูของ Chrome', "You can install again from the Chrome menu."));
  } catch {
    showMessage(uiText('เปิดเมนู Chrome แล้วเลือกติดตั้งแอป', "Open the Chrome menu and choose Install app."));
  }
});
window.addEventListener('appinstalled', () => {
  button.hidden = true;
  showMessage(uiText('ติดตั้ง Candle Wolf แล้ว', "Candle Wolf installed"));
});
