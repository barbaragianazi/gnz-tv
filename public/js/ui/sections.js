// Barra acima do guia: assistir por canal ou por categoria e, por canal, as
// abas que filtram a lista (Tecnologia, Notícias...).
import { $, el } from './dom.js';

export function createSections({ onSelect, onBrowse }) {
  const filters = $('filters');
  let key = '';
  $('browse-channel').addEventListener('click', () => onBrowse(false));
  $('browse-category').addEventListener('click', () => onBrowse(true));

  return {
    render(sections, current, byCategory) {
      $('browse-channel').setAttribute('aria-pressed', String(!byCategory));
      $('browse-category').setAttribute('aria-pressed', String(byCategory));
      filters.hidden = byCategory || sections.length < 2; // com uma só, não há o que filtrar
      const names = ['Todos', ...sections];
      if (names.join('\n') !== key) {
        key = names.join('\n');
        filters.replaceChildren(...names.map((name, i) => el('button', { text: name, onclick: () => onSelect(i ? name : null) })));
      }
      [...filters.children].forEach((node, i) => node.setAttribute('aria-pressed', String(i ? names[i] === current : !current)));
    },
  };
}
