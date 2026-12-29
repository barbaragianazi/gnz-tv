// Só uma linha do guia fica aberta por vez: a que está em uso. Nela os cards
// mostram o texto embaixo da capa; as outras linhas ficam só com as miniaturas.
//
// O layout final é aplicado de uma vez e as linhas deslizam até ele com
// transform, que é leve. A soma das alturas não muda (uma abre, outra fecha),
// então a linha apontada continua sempre embaixo do ponteiro.
const DWELL = 60; // ms do ponteiro em outra linha, para não abrir todas ao passar
const TIMING = { duration: 160, easing: 'cubic-bezier(.2, .7, .3, 1)' };
const PEEK = 5;   // quanto do próximo card fica à vista, em rem

export function createActiveRow({ root }) {
  const html = document.documentElement;
  const rem = () => parseFloat(getComputedStyle(html).fontSize);
  let row = null;     // linha aberta
  let card = null;    // card em destaque dentro dela
  let waiting = null; // linha apontada, prestes a abrir
  let timer = null;
  let byPointer = false; // a última ação foi do ponteiro, e não do teclado
  let lastX = null;
  let lastY = null;

  const scroller = () => (/auto|scroll/.test(getComputedStyle(root).overflowY) ? root : document.getElementById('stage'));
  const clear = (nodes) => nodes.forEach((node) => node.getAnimations().forEach((a) => a.cancel()));

  function slide(nodes, before, axis) {
    nodes.forEach((node, i) => {
      const delta = before[i] - node.getBoundingClientRect()[axis === 'Y' ? 'top' : 'left'];
      if (Math.abs(delta) > 1) node.animate([{ transform: `translate${axis}(${delta}px)` }, { transform: 'none' }], TIMING);
    });
  }

  /** Rola na vertical só o necessário. O ponteiro não pode perder a linha. */
  function showRow(pointerY) {
    const box = row.getBoundingClientRect();
    const area = scroller().getBoundingClientRect();
    const title = row.previousElementSibling;
    const top = title && title.matches('.guide-group') ? title.getBoundingClientRect().top : box.top;
    let by = Math.min(box.bottom - area.bottom, top - area.top); // falta embaixo
    if (top < area.top) by = top - area.top;                    // falta em cima
    else if (by < 0) by = 0;
    if (pointerY !== undefined) by = Math.max(0, Math.min(by, box.bottom - pointerY - 20));
    if (by) scroller().scrollTop += by;
  }

  /** Com as setas, traz o card para a tela e deixa à vista uma ponta do próximo. */
  function showCard() {
    const track = card.parentElement;
    const cards = [...track.children];
    const before = cards.map((node) => node.getBoundingClientRect().left);
    clear(cards);
    const area = track.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    const left = box.left - 6 - area.left;
    const right = box.right + PEEK * rem() - area.right;
    const from = track.scrollLeft;
    if (left < 0) track.scrollLeft += left;
    else if (right > 0) track.scrollLeft += Math.min(right, left);
    if (track.scrollLeft !== from && !html.classList.contains('still')) slide(cards, before, 'X');
  }

  /** `reveal`: rolar a tela até a linha. */
  function openRow(next, { reveal = false, pointerY } = {}) {
    clearTimeout(timer);
    waiting = null;
    if (!next || (next === row && !reveal)) return;
    const nodes = [...root.children];
    const before = nodes.map((node) => node.getBoundingClientRect().top);
    clear(nodes);
    const changed = next !== row;
    if (row) row.classList.remove('active');
    row = next;
    row.classList.add('active');
    if (reveal && html.classList.contains('wide')) showRow(pointerY);
    if (html.classList.contains('still') || !html.classList.contains('wide')) return;
    slide(nodes, before, 'Y');
    if (changed) row.querySelectorAll('.program-text').forEach((text) => text.animate([{ opacity: 0 }, { opacity: 1 }], TIMING));
  }

  function mark(next) {
    if (card === next) return;
    if (card) card.classList.remove('open');
    card = next;
    if (card) card.classList.add('open');
  }

  addEventListener('keydown', () => { byPointer = false; }, true);
  addEventListener('pointerdown', () => { byPointer = true; }, true);
  root.addEventListener('focusin', (event) => {
    const target = event.target.closest('.guide-row');
    if (!target) return;
    mark(event.target.closest('.program'));
    if (byPointer && target === waiting) return; // veio do ponteiro: espera por ele
    // Rolar entre apertar e soltar o botão tiraria o card de baixo do ponteiro.
    openRow(target, { reveal: !byPointer });
    if (!byPointer && card && html.classList.contains('wide')) showCard();
  });
  root.addEventListener('focusout', (event) => { if (!root.contains(event.relatedTarget)) mark(null); });

  if (matchMedia('(hover: hover)').matches) {
    const onPointer = (event) => {
      // Quando a lista se move sob um ponteiro parado, o navegador também avisa.
      if (event.screenX === lastX && event.screenY === lastY) return;
      lastX = event.screenX;
      lastY = event.screenY;
      byPointer = true;
      const target = event.target.closest('.guide-row');
      if (!target) return;
      const over = event.target.closest('.program');
      if (over || event.target.closest('.guide-channel')) mark(over);
      if (target === waiting) return;
      clearTimeout(timer);
      waiting = target;
      // Na linha já aberta não há o que esperar.
      if (target !== row) timer = setTimeout(() => openRow(target, { reveal: true, pointerY: event.clientY }), DWELL);
    };
    root.addEventListener('mouseover', onPointer, { passive: true });
    root.addEventListener('mousemove', onPointer, { passive: true });
    root.addEventListener('mouseleave', () => {
      clearTimeout(timer);
      waiting = null;
      mark(root.contains(document.activeElement) ? document.activeElement.closest('.program') : null);
    });
  }

  return {
    /** O guia foi refeito ou o canal mudou: abre a linha dele, se ninguém estiver usando o guia. */
    follow(preferred) {
      if (row && !row.isConnected) row = null;
      const busy = row && (root.contains(document.activeElement) || root.matches(':hover'));
      if (!busy) openRow(preferred, { reveal: !!preferred && scroller() === root });
    },
  };
}
