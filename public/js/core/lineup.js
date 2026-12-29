// Monta a ordem de exibição de um canal, dando prioridade aos vídeos novos.
const DAY = 24 * 3600000;
const NEW_FOR = 7 * DAY;

/** Publicado nos últimos 7 dias? Vídeos sem data (demonstração) nunca são novos. */
export function isNew(video, now = Date.now()) {
  const age = now - Date.parse(video.publishedAt || '');
  return age >= 0 && age < NEW_FOR;
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/**
 * Primeiro todos os novos, do mais recente ao mais antigo; depois os demais, em
 * ordem variada. Não há sorteio de verdade: a mesma lista gera sempre a mesma
 * ordem, senão a grade mudaria sozinha.
 */
export function buildLineup(videos, { seed = '', now }) {
  const fresh = videos.filter((v) => isNew(v, now))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const others = videos.filter((v) => !fresh.includes(v))
    .sort((a, b) => hash(seed + a.id) - hash(seed + b.id));
  return [...fresh, ...others];
}

const REST = 5; // rodadas até um vídeo de um canal com poucos vídeos se repetir

/**
 * Junta os canais de cada categoria em um canal só, alternando: um vídeo de
 * cada canal por rodada, na ordem de exibição dele (novos primeiro). Canais com
 * menos vídeos recomeçam a própria lista, para continuar aparecendo até o fim.
 */
export function buildMixes(channels, except) {
  const names = [...new Set(channels.map((c) => c.section))].filter((name) => name !== except);
  return names.map((name) => {
    const all = channels.filter((c) => c.section === name && c.videos.length);
    const real = all.filter((c) => !c.simulated);
    const members = real.length ? real : all; // vídeos simulados só se não houver outros
    const rounds = Math.max(0, ...members.map((c) => c.videos.length));
    const videos = [];
    for (let round = 0; round < rounds; round++) {
      for (const channel of members) {
        const video = channel.videos[round % Math.max(channel.videos.length, Math.min(REST, rounds))];
        if (video) videos.push(channel.kind === 'user' && !channel.simulated ? { ...video, author: channel.name } : video);
      }
    }
    return {
      id: `mix:${name}`,
      kind: 'mix',
      name,
      section: name,
      details: members.length === 1 ? `Só ${members[0].name}` : `${members.length} canais`,
      simulated: members.length > 0 && !real.length,
      videos,
      anchor: Math.max(0, ...members.map((c) => c.anchor || 0)) || null,
    };
  }).filter((mix) => mix.videos.length);
}
