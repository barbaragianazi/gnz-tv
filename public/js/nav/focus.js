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

/** Parte visível do elemento dentro da área de rolagem (null se fora dela). */
function clippedRect(node, scroller) {
  const r = node.getBoundingClientRect();
  if (!scroller) return r;
  const s = scroller.getBoundingClientRect();
  const c = { left: Math.max(r.left, s.left), top: Math.max(r.top, s.top), right: Math.min(r.right, s.right), bottom: Math.min(r.bottom, s.bottom) };
  return c.right - c.left > 2 && c.bottom - c.top > 2 ? c : null;
}

export function createFocus({ defaultElement }) {
  let hovered = null;
  let pointerLast = false;

  const isUsable = (node) => node && node.isConnected && node.matches(FOCUSABLE) && isVisible(node);

  function focus(node) {
    pointerLast = false;
    node.focus({ preventScroll: true });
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

    const fromScroller = scrollParent(from);
    const items = [];
    for (const node of document.querySelectorAll(FOCUSABLE)) {
      if (node === from || !isVisible(node) || (row && horizontal && row.contains(node))) continue;
      const scroller = scrollParent(node);
      // Itens rolados para fora só contam se estiverem na mesma área.
      const rect = scroller === fromScroller ? node.getBoundingClientRect() : clippedRect(node, scroller);
      if (rect) items.push({ node, rect });
    }
    const next = pickNext(clippedRect(from, fromScroller) || from.getBoundingClientRect(), items, direction);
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
      // No campo de texto, ← e → movem o cursor.
      if (isTyping() && (direction === 'left' || direction === 'right')) return false;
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
