// Busca os vídeos de um canal na YouTube Data API v3. Roda SÓ no servidor:
// a chave nunca é enviada ao navegador.
import { parseChannelUrl } from '../public/js/core/youtube-url.js';

const API = 'https://www.googleapis.com/youtube/v3/';
const MAX_SHORT = 180; // Shorts têm até 3 minutos

export class ImportError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** 'PT1H2M3S' -> 3723. Sem duração (estreias, ao vivo) -> 0. */
export function parseDuration(text) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(text || '');
  if (!m) return 0;
  const [, d = 0, h = 0, min = 0, s = 0] = m;
  return d * 86400 + h * 3600 + min * 60 + Number(s);
}

/** Dá para tocar no player incorporado, neste país? */
export function isPlayable(item, country) {
  const { status = {}, contentDetails = {}, snippet = {} } = item;
  const region = contentDetails.regionRestriction || {};
  if (!status.embeddable || status.privacyStatus !== 'public') return false;
  if (item.liveStreamingDetails || (snippet.liveBroadcastContent || 'none') !== 'none') return false;
  if (country && region.blocked && region.blocked.includes(country)) return false;
  if (country && region.allowed && !region.allowed.includes(country)) return false;
  return parseDuration(contentDetails.duration) > 0;
}

function apiError(status, body) {
  const error = (body && body.error) || {};
  const reasons = JSON.stringify([error.errors, error.details, error.status]);
  if (/quotaExceeded|rateLimitExceeded|RESOURCE_EXHAUSTED/i.test(reasons)) {
    return new ImportError(429, 'quota', 'O limite diário de consultas ao YouTube acabou. Tente de novo amanhã.');
  }
  if (/API_KEY_INVALID|keyInvalid/i.test(reasons)) {
    return new ImportError(500, 'key', 'A chave da API do YouTube é inválida. Confira a configuração do servidor.');
  }
  if (status === 403 && /SERVICE_DISABLED|accessNotConfigured|BLOCKED|forbidden|PERMISSION_DENIED/i.test(reasons)) {
    return new ImportError(500, 'key', 'A chave não tem acesso à YouTube Data API v3. Confira se a API está ativada e as restrições da chave.');
  }
  return new ImportError(502, 'youtube', `O YouTube respondeu com erro (${status}). Tente novamente.`);
}

/** Foto e capa do canal: só aceita os endereços de imagem do YouTube. */
const imageUrl = (url) => (/^https:\/\/yt3\.(ggpht|googleusercontent)\.com\//.test(url) ? url : null);
const channelPhoto = ({ thumbnails = {} }) => imageUrl((thumbnails.medium || thumbnails.default || {}).url);
const channelBanner = ({ image = {} } = {}) => imageUrl(image.bannerExternalUrl);

/** Começo da descrição do vídeo, sem links, hashtags nem linhas de contato. */
export function summary(text, limit = 280) {
  const clean = String(text || '').split('\n')
    .map((line) => line.trim())
    .filter((line) => /[\p{L}\p{N}]/u.test(line) && !/https?:|www\.|\S@\S|^[#@]/.test(line))
    .join(' ').replace(/\s+/g, ' ');
  if (clean.length <= limit) return clean;
  return `${clean.slice(0, limit).replace(/\s+\S*$/, '')}…`;
}

export async function importChannel(input, { key, country = null, fetch = globalThis.fetch }) {
  const parsed = parseChannelUrl(input);
  if (!parsed.ok) throw new ImportError(400, 'url', parsed.error);
  if (!key) throw new ImportError(503, 'not_configured', 'A importação ainda não foi configurada neste servidor.');

  async function call(resource, params) {
    let response;
    try {
      response = await fetch(`${API}${resource}?${new URLSearchParams(params)}`, {
        headers: { 'X-Goog-Api-Key': key },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new ImportError(502, 'youtube', 'Não foi possível falar com o YouTube. Tente novamente.');
    }
    const body = await response.json().catch(() => null);
    if (response.ok && body) return body;
    if (response.status === 404) return { items: [] };
    throw apiError(response.status, body);
  }

  // Links /c/ não têm busca própria na API; em geral o nome é igual ao @.
  const filter = { id: 'id', handle: 'forHandle', user: 'forUsername', custom: 'forHandle' }[parsed.type];
  const found = await call('channels', { part: 'snippet,contentDetails,brandingSettings', [filter]: parsed.value });
  const channel = found.items && found.items[0];
  if (!channel) {
    throw new ImportError(404, 'not_found', parsed.type === 'custom'
      ? 'Não encontrei este canal pelo link /c/. Abra o canal no YouTube e copie o link com @.'
      : 'Não encontrei este canal no YouTube. Confira o link.');
  }

  // A lista "UULF" traz só vídeos longos, sem Shorts nem lives. Ela não é
  // documentada pelo YouTube; se falhar, usa a lista oficial e corta por duração.
  let onlyLong = true;
  let list = await call('playlistItems', { part: 'contentDetails', maxResults: 50, playlistId: `UULF${channel.id.slice(2)}` });
  if (!list.items || !list.items.length) {
    onlyLong = false;
    const uploads = channel.contentDetails && channel.contentDetails.relatedPlaylists.uploads;
    list = uploads ? await call('playlistItems', { part: 'contentDetails', maxResults: 50, playlistId: uploads }) : { items: [] };
  }
  const ids = (list.items || []).map((item) => item.contentDetails.videoId);
  const details = ids.length
    ? await call('videos', { part: 'snippet,contentDetails,status,liveStreamingDetails', id: ids.join(',') })
    : { items: [] };

  const videos = details.items
    .filter((item) => isPlayable(item, country))
    .map((item) => ({
      id: item.id,
      title: item.snippet.title,
      description: summary(item.snippet.description),
      author: item.snippet.channelTitle,
      duration: parseDuration(item.contentDetails.duration),
      publishedAt: item.snippet.publishedAt,
    }))
    .filter((video) => onlyLong || video.duration > MAX_SHORT)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  if (!videos.length) {
    throw new ImportError(422, 'empty', `${channel.snippet.title} não tem vídeos que possam tocar aqui (Shorts e lives não contam).`);
  }
  return { youtubeId: channel.id, title: channel.snippet.title, photo: channelPhoto(channel.snippet), banner: channelBanner(channel.brandingSettings), videos };
}
