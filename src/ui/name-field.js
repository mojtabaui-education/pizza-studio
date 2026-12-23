import { NAME_DEFAULT, NAME_MAX } from '../data.js';
import { cleanName, graphemes } from '../state.js';
import { COPY } from './copy.js';

// What the box may hold while typing: cleanName's result, plus one trailing space so words can be typed.
export function limitTyping(raw) {
  if (!raw.trim()) return '';
  const clean = cleanName(raw);
  if (clean === NAME_DEFAULT && raw.trim() !== NAME_DEFAULT) return raw.slice(0, NAME_MAX); // nothing usable yet
  const tail = raw.match(/[\s\u200c]$/)?.[0] ?? '';
  return graphemes(clean).length < NAME_MAX ? clean + tail : clean;
}

export function nameField({ value, onName }) {
  const el = document.createElement('div');
  el.className = 'name';
  el.innerHTML = '<label class="sr" for="name"></label><input id="name" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" aria-describedby="letters" /><span id="letters"></span>';
  const [label, input, letters] = el.children;
  label.textContent = COPY.nameLabel;
  input.placeholder = NAME_DEFAULT;
  input.value = value;

  const count = () => { letters.textContent = COPY.letters(Math.min(NAME_MAX, graphemes(input.value.trim()).length), NAME_MAX); };
  function read() {
    const ok = limitTyping(input.value);
    if (ok !== input.value) {
      const at = input.selectionStart;
      input.value = ok;
      input.setSelectionRange(Math.min(at, ok.length), Math.min(at, ok.length));
    }
    count();
    onName(input.value);
  }
  // Rewriting the field in the middle of a composition breaks some phone keyboards, so then only the box follows.
  input.addEventListener('input', (e) => { if (e.isComposing) { count(); onName(input.value); } else read(); });
  input.addEventListener('compositionend', read);
  input.addEventListener('focus', () => input.select());
  count();
  return { el, input };
}
