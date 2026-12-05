import './install.css';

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

if (installed()) showMessage('ตอนนี้เปิด Candle Desk ในโหมดแอปแล้ว');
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
    showMessage(outcome === 'accepted' ? 'ใช้ไอคอน Candle Desk บนหน้าจอหลักเพื่อเปิดกราฟ'
      : 'ติดตั้งอีกครั้งได้จากเมนูของ Chrome');
  } catch {
    showMessage('เปิดเมนู Chrome แล้วเลือกติดตั้งแอป');
  }
});
window.addEventListener('appinstalled', () => {
  button.hidden = true;
  showMessage('ติดตั้ง Candle Desk แล้ว');
});
