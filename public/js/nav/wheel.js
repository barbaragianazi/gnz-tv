// Roda vertical -> rolagem horizontal, somente sobre a grade.

/** Converte linhas/páginas em pixels, conforme deltaMode. */
export function wheelPixels(event, pageSize) {
  const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? pageSize : 1;
  return event.deltaY * unit;
}

export function mapWheelToHorizontal(scroller, { enabled, except, onMapped = () => {} }) {
  scroller.addEventListener('wheel', (event) => {
    if (!enabled() || event.ctrlKey || event.shiftKey) return;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return; // já é horizontal
    if (except && event.target.closest(except)) return;
    const delta = wheelPixels(event, scroller.clientWidth);
    const max = scroller.scrollWidth - scroller.clientWidth;
    // No fim da grade, deixa a página rolar normalmente.
    if ((delta < 0 && scroller.scrollLeft <= 0) || (delta > 0 && scroller.scrollLeft >= max - 1)) return;
    event.preventDefault();
    scroller.scrollLeft += delta;
    onMapped(delta);
  }, { passive: false });
}
