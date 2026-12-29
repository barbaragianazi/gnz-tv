// Régua de tracinhos na borda direita. O traço aceso mostra em que ponto da
// página se está; clicar ou arrastar por ela rola a página inteira. Fica
// sobre o conteúdo, menos o player, que guarda uma folga para ela.
import { $, el } from './dom.js';

const TICKS = 23;
const WAVE = [1, .8, .65]; // largura do traço aceso e dos vizinhos
const REST = .5;           // largura dos demais

export function createScrollRail() {
  const stage = $('stage');
  const rail = $('scroll-rail');
  const ticks = Array.from({ length: TICKS }, () => el('i'));
  rail.append(...ticks);
  let lit = -1;
  let dragging = false;

  const max = () => stage.scrollHeight - stage.clientHeight;

  function refresh() {
    rail.hidden = max() <= 1;
    if (rail.hidden) return;
    const progress = Math.min(1, Math.max(0, stage.scrollTop / max()));
    const now = Math.round(progress * (TICKS - 1));
    if (now === lit) return;
    lit = now;
    ticks.forEach((tick, i) => {
      tick.classList.toggle('on', i === now);
      tick.style.transform = `scaleX(${WAVE[Math.abs(i - now)] || REST})`;
    });
  }

  /** Leva a página ao ponto da régua que está sob o ponteiro. */
  function follow(event) {
    const first = ticks[0].getBoundingClientRect().top;
    const last = ticks[TICKS - 1].getBoundingClientRect().top;
    stage.scrollTop = ((event.clientY - first) / (last - first)) * max();
  }

  rail.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    dragging = true;
    rail.setPointerCapture(event.pointerId); // vale também sobre o vídeo
    rail.classList.add('dragging');
    follow(event);
  });
  rail.addEventListener('pointermove', (event) => { if (dragging) follow(event); });
  rail.addEventListener('lostpointercapture', () => {
    dragging = false;
    rail.classList.remove('dragging');
  });
  rail.addEventListener('mousedown', (event) => event.preventDefault()); // não rouba o foco
  // A roda sobre a régua também rola a página.
  rail.addEventListener('wheel', (event) => { stage.scrollTop += event.deltaY * (event.deltaMode ? 32 : 1); }, { passive: true });

  stage.addEventListener('scroll', refresh, { passive: true });
  // Trocar de tela ou de lista muda a altura da página.
  const sizes = new ResizeObserver(refresh);
  sizes.observe(stage);
  stage.querySelectorAll('section, .panel').forEach((node) => sizes.observe(node));
}
