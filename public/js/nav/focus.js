// Navegação híbrida: setas e ponteiro compartilham o mesmo foco.
import { pickNext } from './spatial.js';
import { isTv, isTyping, isVisible } from '../ui/dom.js';

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), [tabindex="0"]';
const DIRECTIONS = { ArrowLeft: 'left', ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down' };
const KEYCODES = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };

export const directionOf = (event) => DIRECTIONS[event.key] || KEYCODES[event.keyCode] || null;

function scrollParent(node) {
  for (let p = node.parentElement; p && p !== document.body; p = p.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(p);
    if (/auto|scroll/.test(overflowX + overflowY)) return p;
  }
  return null;
}

/**
 * Parte do elemento que aparece na tela, vista a partir de `from`. Áreas de
 * rolagem que também contêm `from` não cortam: dentro delas dá para rolar até
 * o item. Retorna null se ele estiver escondido em outra área.
 */
function reachableRect(node, from) {
  const r = node.getBoundingClientRect();
  const c = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  for (let p = scrollParent(node); p; p = scrollParent(p)) {
    if (p.contains(from) && from !== node) break;
    const s = p.getBoundingClientRect();
    c.left = Math.max(c.left, s.left); c.right = Math.min(c.right, s.right);
    c.top = Math.max(c.top, s.top); c.bottom = Math.min(c.bottom, s.bottom);
  }
  return c.right - c.left > 2 && c.bottom - c.top > 2 ? c : null;
}

export function createFocus({ defaultElement }) {
  let hovered = null;
  let pointerLast = false;

  const isUsable = (node) => node && node.isConnected && node.matches(FOCUSABLE) && isVisible(node);

  function focus(node) {
    pointerLast = false;
    node.focus({ preventScroll: true });
    // No guia largo, quem rola é a própria linha ao abrir (ui/active-row.js).
    if (document.documentElement.classList.contains('wide') && node.closest('.guide-row')) return;
    node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function current() {
    if (pointerLast && isUsable(hovered) && !isTyping()) return hovered;
    return isUsable(document.activeElement) ? document.activeElement : null;
  }

  function move(direction) {
    const from = current();
    if (!from) {
      const target = defaultElement();
      if (isUsable(target)) focus(target);
      return;
    }
    const horizontal = direction === 'left' || direction === 'right';
    const step = direction === 'left' || direction === 'up' ? -1 : 1;

    // Áreas de texto roláveis usam ↑ e ↓ para rolar antes de liberar o foco.
    if (from.matches('[data-scroll-keys]') && !horizontal) {
      const before = from.scrollTop;
      from.scrollTop += step * 80;
      if (from.scrollTop !== before) { if (document.activeElement !== from) focus(from); return; }
    }
    // Dentro de uma linha (guia), segue a ordem dos programas.
    const row = from.closest('[data-nav-row]');
    if (row && horizontal) {
      const items = [...row.querySelectorAll(FOCUSABLE)];
      const next = items[items.indexOf(from) + step];
      if (next) return focus(next);
    }

    // De uma linha do guia para a vizinha: pela ordem, e não pela distância, que
    // muda enquanto as linhas deslizam.
    if (row && !horizontal && row.matches('.guide-row')) {
      let next = row;
      do next = step < 0 ? next.previousElementSibling : next.nextElementSibling; while (next && !next.matches('.guide-row'));
      if (next) {
        const center = (node) => { const r = node.getBoundingClientRect(); return (r.left + r.right) / 2; };
        const distance = (node) => Math.abs(center(node) - center(from));
        const nodes = [...next.querySelectorAll(FOCUSABLE)].filter((node) => reachableRect(node, from));
        if (nodes.length) return focus(nodes.reduce((a, b) => (distance(b) < distance(a) ? b : a)));
      }
    }

    const fromScroller = scrollParent(from);
    // No menu lateral se entra pela seta ←. Subindo ou descendo, ele poderia estar
    // mais perto do que o item seguinte e desviaria o foco.
    const skipMenu = !horizontal && document.documentElement.classList.contains('wide') && !from.closest('.tabs');
    const items = [];
    for (const node of document.querySelectorAll(FOCUSABLE)) {
      if (skipMenu && node.closest('.tabs')) continue;
      if (node === from || !isVisible(node) || (row && horizontal && row.contains(node))) continue;
      // Ao subir ou descer, as abas de seção contam como uma faixa inteira (senão
      // o foco as pularia) e se entra pela aba selecionada.
      const bar = !horizontal && node.closest('.section-bar');
      if (bar && !bar.contains(from)) {
        if (node.getAttribute('aria-pressed') !== 'true') continue;
        const { top, bottom } = bar.getBoundingClientRect();
        const { left, right } = from.getBoundingClientRect();
        items.push({ node, rect: { top, bottom, left, right } });
        continue;
      }
      const rect = reachableRect(node, from);
      if (rect) items.push({ node, rect });
    }
    const next = pickNext(reachableRect(from, from) || from.getBoundingClientRect(), items, direction);
    if (next) return focus(next.node);
    if (!horizontal) (fromScroller || document.getElementById('stage')).scrollBy({ top: step * 120 });
  }

  return {
    current,
    focus,
    /** Retorna true se a tecla foi usada. */
    handleKey(event) {
      const direction = directionOf(event);
      if (!direction || event.ctrlKey || event.altKey || event.metaKey) return false;
      // No campo de texto, ← e → movem o cursor. Na TV, saem dele quando o cursor
      // já está na ponta: não há Tab no controle para chegar ao menu.
      if (isTyping() && (direction === 'left' || direction === 'right')) {
        const { selectionStart, selectionEnd, value } = document.activeElement;
        const atEdge = selectionStart === selectionEnd && selectionStart === (direction === 'left' ? 0 : value.length);
        if (!isTv() || !atEdge) return false;
      }
      event.preventDefault();
      move(direction);
      return true;
    },
    /** Só deve receber movimentos reais do ponteiro. */
    handlePointer(target) {
      const node = target instanceof Element ? target.closest(FOCUSABLE) : null;
      pointerLast = true;
      if (node === hovered) return;
      hovered = node;
      // Na TV o foco acompanha o ponteiro, exceto durante a digitação.
      if (isTv() && node && !isTyping()) node.focus({ preventScroll: true });
    },
  };
}
