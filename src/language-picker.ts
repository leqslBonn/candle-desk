import { language, switchLanguage, uiText } from './language';
import { staticEnglish } from './static-english';

function translatePage() {
  const nodes = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const value = node.nodeValue ?? '';
    const text = value.trim();
    if (Object.hasOwn(staticEnglish, text)) node.nodeValue = value.replace(text, () => staticEnglish[text]);
  }
  const attributes = ['aria-label', 'title', 'placeholder', 'content', 'data-label'];
  for (const node of document.querySelectorAll(attributes.map((attribute) => '[' + attribute + ']').join(','))) {
    for (const attribute of attributes) {
      const value = node.getAttribute(attribute);
      if (value && Object.hasOwn(staticEnglish, value)) node.setAttribute(attribute, staticEnglish[value]);
    }
  }
}

export function bindLanguage(button: HTMLButtonElement) {
  document.documentElement.lang = language;
  if (language === 'en') translatePage();
  const label = uiText('เปลี่ยนภาษาเป็นอังกฤษ', 'Switch language to Thai');
  button.textContent = uiText('EN', 'ไทย');
  button.title = label;
  button.setAttribute('aria-label', label);
  button.hidden = false;
  button.addEventListener('click', switchLanguage);
}
