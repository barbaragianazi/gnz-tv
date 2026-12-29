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

/**
 * Capa do vídeo. A grande nem sempre existe: o YouTube devolve no lugar uma
 * imagem cinza de 120px, e aí vale a capa padrão, que existe sempre.
 */
export function cover(id, big) {
  const src = (name) => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/${name}.jpg`;
  const node = el('img', { alt: '', loading: 'lazy' });
  if (big) {
    const fallback = () => { if (!node.src.endsWith('/hqdefault.jpg')) node.src = src('hqdefault'); };
    node.addEventListener('error', fallback);
    node.addEventListener('load', () => { if (node.naturalWidth <= 120) fallback(); });
  }
  node.src = src(big ? 'hq720' : 'hqdefault');
  return node;
}

/**
 * Capa do canal: a imagem larga do topo dele no YouTube, só a faixa central
 * (3:1), onde ficam o nome e o logo. Sem ela, vale a capa de um vídeo.
 */
export function channelCover({ banner, videos }) {
  const fallback = () => (videos && videos.length ? cover(videos[0].id, true) : '');
  if (!banner) return fallback();
  return el('img', {
    src: `${banner.split('=')[0]}=w960-fcrop64=1,3333527dccccad82-rj`, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer',
    onerror: (e) => e.target.replaceWith(fallback()),
  });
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
