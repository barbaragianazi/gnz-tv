// Área de testes de rolagem para o Magic Remote.
import { mapWheelToHorizontal } from '../nav/wheel.js';
import { $, el, setText } from './dom.js';

export function createLab() {
  $('lab-v').append(...Array.from({ length: 40 }, (_, i) => el('p', { text: `Linha ${i + 1}` })));
  for (const id of ['lab-h', 'lab-n']) {
    $(id).append(...Array.from({ length: 24 }, (_, i) => el('button', { text: `Item ${i + 1}` })));
  }
  mapWheelToHorizontal($('lab-h'), { enabled: () => true });

  for (const [id, vertical] of [['lab-v', true], ['lab-h', false], ['lab-n', false]]) {
    const area = $(id);
    let wheels = 0;
    let scrolls = 0;
    let last = '-';
    const show = () => setText($(`${id}-count`),
      `wheel: ${wheels} | scroll: ${scrolls} | delta: ${last} | posição: ${Math.round(vertical ? area.scrollTop : area.scrollLeft)}px`);
    area.addEventListener('wheel', (e) => { wheels++; last = `${Math.round(e.deltaX)}, ${Math.round(e.deltaY)}`; show(); }, { passive: true });
    area.addEventListener('scroll', () => { scrolls++; show(); }, { passive: true });
    show();
  }
}
