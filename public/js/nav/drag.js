// Clicar e arrastar com o mouse para rolar na horizontal. No toque, o próprio
// navegador já faz isso.
const THRESHOLD = 8; // px até virar arraste; menos que isso continua sendo clique

export function dragToScroll(scroller) {
  let lastX = null; // null: botão solto
  let startX = 0;
  let dragging = false;

  scroller.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    if (scroller.scrollWidth <= scroller.clientWidth) return;
    startX = lastX = event.clientX;
    dragging = false;
  });
  scroller.addEventListener('pointermove', (event) => {
    if (lastX === null) return;
    if (!(event.buttons & 1)) { stop(); return; } // soltou fora da janela
    if (!dragging) {
      if (Math.abs(event.clientX - startX) < THRESHOLD) return;
      dragging = true;
      scroller.setPointerCapture(event.pointerId); // continua valendo fora da linha
      scroller.classList.add('dragging');
    }
    scroller.scrollLeft -= event.clientX - lastX;
    lastX = event.clientX;
  });

  function stop() {
    lastX = null;
    scroller.classList.remove('dragging');
    // O clique vem logo depois de soltar: só então o arraste termina de fato.
    setTimeout(() => { dragging = false; });
  }
  scroller.addEventListener('pointerup', stop);
  scroller.addEventListener('pointercancel', stop);
  // Soltar depois de arrastar não pode abrir o vídeo.
  scroller.addEventListener('click', (event) => {
    if (!dragging) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  // Sem isto o navegador arrastaria a imagem da capa.
  scroller.addEventListener('dragstart', (event) => event.preventDefault());
}
