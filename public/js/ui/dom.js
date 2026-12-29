export const $ = (id) => document.getElementById(id);

/** Cria elementos sempre com textContent: nomes de canais nunca viram HTML. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  if (tag === 'button') node.type = 'button';
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, '');
    else if (value !== false && value != null) node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

/** Foto do canal. Sem foto, ou se ela não carregar, não ocupa espaço. */
export function avatar({ photo }) {
  if (!photo) return '';
  return el('img', { class: 'avatar', src: photo, alt: '', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() });
}

/** Ícone do conjunto declarado no index.html, com o nome que aparece ao focar. */
export function iconButton(icon, label, props) {
  const node = el('button', { ...props, class: 'icon' }, el('span', { class: 'tip', text: label }));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `#${icon}`);
  svg.append(use);
  node.prepend(svg);
  return node;
}

/** Só escreve se mudou, para não disparar leitores de tela à toa. */
export function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

export function showNotice(node, text, ok = false) {
  node.hidden = !text;
  node.classList.toggle('ok', ok);
  setText(node, text || '');
}

export const hhmm = (time) => new Date(time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function duration(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const isTv = () => document.documentElement.dataset.ui === 'tv';
export const isVisible = (node) => node.getClientRects().length > 0;
export const isTyping = () => !!document.activeElement && document.activeElement.matches('input');
