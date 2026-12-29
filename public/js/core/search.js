// Busca nos canais cadastrados e nos vídeos deles (sem tela e sem internet).
const FILLER = new Set(['a', 'as', 'o', 'os', 'e', 'de', 'da', 'das', 'do', 'dos', 'em', 'na', 'no', 'nas', 'nos', 'um', 'uma', 'com', 'para', 'por']);

/** Sem acentos, maiúsculas nem pontuação: o ditado costuma pôr ponto no fim. */
export const normalize = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function parseQuery(query) {
  const phrase = normalize(query);
  const all = phrase.split(' ').filter(Boolean);
  const useful = all.filter((word) => !FILLER.has(word));
  return { phrase, words: useful.length ? useful : all, joined: phrase.replace(/ /g, '') };
}

/** Todas as palavras aparecem? As de 1 ou 2 letras só valem no começo de uma palavra. */
function matches(text, { words, joined }) {
  if (words.every((word) => ` ${text}`.includes(word.length > 2 ? word : ` ${word}`))) return true;
  // O ditado separa nomes escritos juntos: "manual do mundo", @manualdomundo.
  return joined.length > 3 && text.replace(/ /g, '').includes(joined);
}

/**
 * Canais e vídeos encontrados, dos mais relevantes aos menos. Cada vídeo vem com
 * o canal e a posição nele, que é o que o player precisa para tocá-lo.
 */
export function search(channels, query, limit = 60) {
  const q = parseQuery(query);
  if (!q.words.length) return { channels: [], videos: [] };
  const byScore = (a, b) => b.score - a.score || b.date - a.date;

  const foundChannels = channels.map((channel) => ({
    channel, date: 0, score: matches(normalize(channel.name), q) ? 2 : matches(normalize(channel.section), q) ? 1 : 0,
  })).filter((item) => item.score).sort(byScore).map((item) => item.channel);

  const videos = new Map(); // o mesmo vídeo pode estar em mais de um canal
  for (const channel of channels) {
    if (channel.simulated) continue; // os vídeos não são dele
    channel.videos.forEach((video, index) => {
      const title = normalize(video.title);
      const names = `${title} ${normalize(video.author)} ${normalize(channel.name)}`;
      const score = ` ${title} `.includes(` ${q.phrase} `) ? 4
        : matches(title, q) ? 3
          : matches(names, q) ? 2
            : matches(`${names} ${normalize(channel.section)} ${normalize(video.description)}`, q) ? 1 : 0;
      const known = videos.get(video.id);
      if (score && (!known || known.score < score)) videos.set(video.id, { channel, index, video, score, date: Date.parse(video.publishedAt || '') || 0 });
    });
  }
  return { channels: foundChannels, videos: [...videos.values()].sort(byScore).slice(0, limit) };
}
