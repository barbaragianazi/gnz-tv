// Única porta de entrada para os dados. A interface nunca toca no storage.
// Os canais de demonstração vêm do JSON; só as diferenças ficam salvas
// (canais do usuário, nomes alterados e demonstrações removidas).
import { buildLineup } from '../core/lineup.js';
import { parseChannelUrl } from '../core/youtube-url.js';

const DEFAULT_SETTINGS = { immersive: null, wheelHorizontal: true, tvFullscreen: true, motion: true, byCategory: false, lastChannelId: null };
export const NO_SECTION = 'Outros';
const SIMULATED_COUNT = 5;
const HOUR = 3600000;
const REFRESH_AFTER = 12 * HOUR;
// As regras da API proíbem guardar dados por mais de 30 dias sem atualizar.
const EXPIRE_AFTER = 29 * 24 * HOUR;

const newId = () => `user-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function createRepository({ storage, demoChannels, importChannel, now = () => Date.now() }) {
  const pool = demoChannels.flatMap((c) => c.videos);

  async function load() {
    const data = (await storage.get('channels')) || {};
    return {
      user: Array.isArray(data.user) ? data.user : [],
      hiddenDemo: Array.isArray(data.hiddenDemo) ? data.hiddenDemo : [],
      demoNames: data.demoNames || {},
      demoSections: data.demoSections || {},
    };
  }

  // Sem a API do YouTube, canais do usuário recebem vídeos de demonstração.
  function simulatedVideos(id) {
    let hash = 0;
    for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return Array.from({ length: Math.min(SIMULATED_COUNT, pool.length) }, (_, i) => pool[(hash + i) % pool.length]);
  }

  function checkUrl(data, input, exceptId) {
    const parsed = parseChannelUrl(input);
    if (!parsed.ok) throw new Error(parsed.error);
    const same = data.user.find((c) => c.id !== exceptId && c.url.toLowerCase() === parsed.url.toLowerCase());
    if (same) throw new Error(`Este canal já está cadastrado como "${same.name}".`);
    return parsed;
  }

  /** Busca os vídeos reais. Sem chave no servidor, devolve null (simulado). */
  async function fetchVideos(url) {
    try {
      const { youtubeId, title, photo = null, banner, videos } = await importChannel(url);
      return { youtubeId, title, photo, banner, videos, described: true, fetchedAt: now() };
    } catch (error) {
      if (error.code === 'not_configured') return null;
      throw error;
    }
  }

  function checkSameChannel(data, imported, exceptId) {
    const same = imported && data.user.find((c) => c.id !== exceptId && c.youtubeId === imported.youtubeId);
    if (same) throw new Error(`Este canal já está cadastrado como "${same.name}".`);
  }

  const isFresh = (c, limit) => Array.isArray(c.videos) && c.videos.length > 0 && now() - c.fetchedAt < limit;

  const cleanName = (name) => String(name || '').trim().slice(0, 60);

  // Mesma seção com outra grafia (tecnologia / Tecnologia) não vira duas.
  const cleanSection = (text) => {
    const value = String(text || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    return value.charAt(0).toUpperCase() + value.slice(1);
  };

  return {
    async getChannels() {
      const data = await load();
      const demos = demoChannels
        .filter((c) => !data.hiddenDemo.includes(c.id))
        .map((c) => ({ ...c, kind: 'demo', name: data.demoNames[c.id] || c.name, section: data.demoSections[c.id] || c.section || NO_SECTION }));
      const users = data.user.map((c) => {
        const real = isFresh(c, EXPIRE_AFTER);
        // A ordem usa a data da última busca, e não a hora atual: assim a grade
        // só muda quando a lista muda. A programação recomeça a cada busca, para
        // os vídeos novos irem ao ar logo em seguida.
        const videos = real ? buildLineup(c.videos, { seed: c.youtubeId, now: c.fetchedAt }) : simulatedVideos(c.id);
        return { ...c, kind: 'user', section: c.section || NO_SECTION, simulated: !real, photo: (real && c.photo) || null, banner: (real && c.banner) || null, videos, anchor: real ? c.fetchedAt : null, videoCount: real ? c.videos.length : 0 };
      });
      const all = [...demos, ...users];
      // Agrupa por seção, na ordem em que elas aparecem; 'Outros' por último.
      const order = [...new Set(all.map((c) => c.section))].filter((s) => s !== NO_SECTION).concat(NO_SECTION);
      return order.flatMap((s) => all.filter((c) => c.section === s));
    },

    async addChannel({ url, name, section }) {
      const parsed = checkUrl(await load(), url);
      const imported = await fetchVideos(parsed.url);
      const data = await load(); // relê: a busca demora e algo pode ter mudado
      checkSameChannel(data, imported);
      const channel = { id: newId(), url: parsed.url, name: cleanName(name) || (imported && imported.title) || parsed.value, section: cleanSection(section), ...imported };
      data.user.push(channel);
      await storage.set('channels', data);
      return channel;
    },

    async updateChannel(id, { url, name, section }) {
      let data = await load();
      let user = data.user.find((c) => c.id === id);
      if (user) {
        const parsed = checkUrl(data, url, id);
        if (parsed.url !== user.url) {
          const imported = await fetchVideos(parsed.url);
          data = await load();
          checkSameChannel(data, imported, id);
          user = data.user.find((c) => c.id === id);
          Object.assign(user, imported || { youtubeId: null, title: null, photo: null, banner: null, videos: null, fetchedAt: null }, { url: parsed.url });
        }
        user.section = cleanSection(section);
        user.name = cleanName(name) || user.title || parsed.value;
      } else {
        if (cleanName(name)) data.demoNames[id] = cleanName(name);
        else delete data.demoNames[id];
        if (cleanSection(section)) data.demoSections[id] = cleanSection(section);
        else delete data.demoSections[id];
      }
      await storage.set('channels', data);
    },

    /** Atualiza um canal. Retorna false se o servidor não tiver chave. */
    async refreshChannel(id) {
      const before = (await load()).user.find((c) => c.id === id);
      const imported = before && await fetchVideos(before.url);
      if (!imported) return false;
      const data = await load();
      const user = data.user.find((c) => c.id === id);
      if (!user || user.url !== before.url) return false; // mudou durante a busca
      // Nome ainda automático (ex.: @canal): passa a usar o nome real.
      const automatic = user.name === user.title || user.url.endsWith(`/${user.name}`);
      Object.assign(user, imported, automatic ? { name: imported.title } : {});
      await storage.set('channels', data);
      return true;
    },

    async getStaleIds() {
      // Sem a foto, a capa ou as descrições: canal salvo por uma versão anterior.
      // Canal que não tem capa guarda null e não entra aqui.
      return (await load()).user.filter((c) => c.photo === undefined || c.banner === undefined || !c.described || !isFresh(c, REFRESH_AFTER)).map((c) => c.id);
    },

    async deleteChannel(id) {
      const data = await load();
      if (demoChannels.some((c) => c.id === id)) data.hiddenDemo.push(id);
      data.user = data.user.filter((c) => c.id !== id);
      await storage.set('channels', data);
    },

    async restoreDemos() {
      const data = await load();
      data.hiddenDemo = [];
      data.demoNames = {};
      data.demoSections = {};
      await storage.set('channels', data);
    },

    async getSettings() {
      return { ...DEFAULT_SETTINGS, ...(await storage.get('settings')) };
    },

    async saveSettings(patch) {
      const next = { ...(await this.getSettings()), ...patch };
      await storage.set('settings', next);
      return next;
    },
  };
}
