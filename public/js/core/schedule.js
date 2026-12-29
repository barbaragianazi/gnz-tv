// Programação contínua. A grade é calculada, não armazenada: a lista de vídeos
// se repete a partir de uma âncora (data fixa ou, nos canais importados, a hora
// da última busca), então a mesma lista e âncora dão sempre o mesmo programa.
export const ANCHOR = Date.UTC(2026, 0, 1);

const mod = (a, b) => ((a % b) + b) % b;

/** Programa no ar em `time` (ms). Retorna null se o canal não tiver vídeos. */
export function programAt(videos, time, anchor = ANCHOR) {
  const cycle = videos.reduce((sum, v) => sum + v.duration * 1000, 0);
  if (!(cycle > 0)) return null;
  let position = mod(time - (anchor || ANCHOR), cycle);
  for (let index = 0; index < videos.length; index++) {
    const length = videos[index].duration * 1000;
    if (position < length) {
      const start = time - position;
      return { index, video: videos[index], start, end: start + length, offset: position / 1000 };
    }
    position -= length;
  }
  return null;
}

/** Todos os programas que tocam o intervalo [from, to). */
export function programsBetween(videos, from, to, anchor) {
  const list = [];
  let program = programAt(videos, from, anchor);
  while (program && program.start < to) {
    list.push(program);
    program = programAt(videos, program.end, anchor);
  }
  return list;
}

/** O programa no ar e os seguintes, até completar `count`. */
export function programsFrom(videos, time, count, anchor) {
  const list = [];
  let program = programAt(videos, time, anchor);
  while (program && list.length < count) {
    list.push(program);
    program = programAt(videos, program.end, anchor);
  }
  return list;
}
