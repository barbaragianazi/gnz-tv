// Escolhe o próximo elemento numa direção, só com geometria (sem DOM).
export function pickNext(from, items, direction) {
  const horizontal = direction === 'left' || direction === 'right';
  const [start, end] = horizontal ? ['left', 'right'] : ['top', 'bottom'];
  const [crossStart, crossEnd] = horizontal ? ['top', 'bottom'] : ['left', 'right'];
  const forward = direction === 'right' || direction === 'down';
  let best = null;
  let bestScore = Infinity;
  for (const item of items) {
    const r = item.rect;
    const advance = forward ? r[start] - from[end] : from[start] - r[end];
    const centers = (r[start] + r[end] - from[start] - from[end]) / 2;
    // Precisa estar mesmo naquela direção; tolera pequena sobreposição.
    if (advance < -4 || (forward ? centers <= 0 : centers >= 0)) continue;
    const gap = Math.max(0, r[crossStart] - from[crossEnd], from[crossStart] - r[crossEnd]);
    const crossCenters = Math.abs(r[crossStart] + r[crossEnd] - from[crossStart] - from[crossEnd]) / 2;
    const score = Math.max(0, advance) + gap * 3 + crossCenters * 0.2;
    if (score < bestScore) { bestScore = score; best = item; }
  }
  return best;
}
