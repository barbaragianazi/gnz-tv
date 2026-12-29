import test from 'node:test';
import assert from 'node:assert/strict';
import { importChannel, isPlayable, parseDuration, summary } from '../server/youtube.js';
import { GET } from '../api/channel.js';

const ID = `UC${'x'.repeat(22)}`;
const video = (id, extra = {}) => ({
  id,
  snippet: { title: `T ${id}`, channelTitle: 'Canal', publishedAt: '2026-01-01T00:00:00Z', liveBroadcastContent: 'none', ...extra.snippet },
  contentDetails: { duration: 'PT10M', ...extra.contentDetails },
  status: { embeddable: true, privacyStatus: 'public', ...extra.status },
  ...(extra.live ? { liveStreamingDetails: {} } : {}),
});

function fake({ long = true, banner = 'https://yt3.googleusercontent.com/capa', videos }) {
  const calls = [];
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
  return {
    calls,
    fetch: async (address, options) => {
      const url = new URL(address);
      calls.push({ url, options });
      const name = url.pathname.split('/').pop();
      if (name === 'channels') return reply(200, { items: [{ id: ID, snippet: { title: 'Canal', thumbnails: { medium: { url: 'https://yt3.ggpht.com/foto' } } }, contentDetails: { relatedPlaylists: { uploads: `UU${ID.slice(2)}` } }, brandingSettings: { image: { bannerExternalUrl: banner } } }] });
      if (name === 'playlistItems') {
        if (url.searchParams.get('playlistId').startsWith('UULF') && !long) return reply(404, {});
        return reply(200, { items: videos.map((v) => ({ contentDetails: { videoId: v.id } })) });
      }
      return reply(200, { items: videos });
    },
  };
}

test('duração ISO 8601', () => {
  assert.deepEqual(['PT15M33S', 'PT1H', 'P1DT1S', 'P0D', undefined].map(parseDuration), [933, 3600, 86401, 0, 0]);
});

test('resumo da descrição', () => {
  assert.equal(summary('Primeira linha.\n\nSiga: https://x.com/a\n#tag\ncontato@x.com\n-----\nSegunda  linha.'), 'Primeira linha. Segunda linha.');
  assert.equal(summary('palavra '.repeat(10), 20), 'palavra palavra…');
  assert.equal(summary(undefined), '');
});

test('filtra o que não toca', () => {
  assert.ok(isPlayable(video('a')));
  assert.ok(!isPlayable(video('a', { live: true })));
  assert.ok(!isPlayable(video('a', { status: { embeddable: false } })));
  assert.ok(!isPlayable(video('a', { snippet: { liveBroadcastContent: 'upcoming' } })));
  assert.ok(isPlayable(video('a', { contentDetails: { contentRating: { ytRating: 'ytAgeRestricted' } } })));
  assert.ok(!isPlayable(video('a', { contentDetails: { regionRestriction: { blocked: ['BR'] } } }), 'BR'));
  assert.ok(!isPlayable(video('a', { contentDetails: { regionRestriction: { allowed: ['US'] } } }), 'BR'));
  assert.ok(isPlayable(video('a', { contentDetails: { regionRestriction: { allowed: ['BR'] } } }), 'BR'));
});

test('importa do mais novo para o mais antigo, com a chave só no cabeçalho', async () => {
  const f = fake({ videos: [video('velho'), video('novo', { snippet: { publishedAt: '2026-05-01T00:00:00Z' } }), video('curto', { contentDetails: { duration: 'PT2M' } })] });
  const result = await importChannel('youtube.com/@canal', { key: 'segredo', fetch: f.fetch });
  assert.deepEqual(result.videos.map((v) => v.id), ['novo', 'velho', 'curto']);
  assert.equal(result.photo, 'https://yt3.ggpht.com/foto');
  assert.equal(result.banner, 'https://yt3.googleusercontent.com/capa');
  assert.equal(f.calls[0].url.searchParams.get('forHandle'), '@canal');
  assert.ok(f.calls.every((c) => !c.url.href.includes('segredo') && c.options.headers['X-Goog-Api-Key'] === 'segredo'));
});

test('capa: sem ela, ou de outro endereço, devolve null', async () => {
  for (const banner of [undefined, 'https://exemplo.com/capa']) {
    const f = fake({ banner: banner || null, videos: [video('a')] });
    assert.equal((await importChannel('youtube.com/@canal', { key: 'k', fetch: f.fetch })).banner, null);
  }
});

test('sem a lista de vídeos longos, corta até 3 minutos', async () => {
  const f = fake({ long: false, videos: [video('a'), video('short', { contentDetails: { duration: 'PT3M' } })] });
  const result = await importChannel(`youtube.com/channel/${ID}`, { key: 'k', fetch: f.fetch });
  assert.deepEqual(result.videos.map((v) => v.id), ['a']);
});

test('erros viram mensagens claras', async () => {
  const failing = (status, error) => async () => ({ ok: false, status, json: async () => ({ error }) });
  const run = (fetch) => importChannel('youtube.com/@canal', { key: 'k', fetch });
  await assert.rejects(run(failing(403, { errors: [{ reason: 'quotaExceeded' }] })), { code: 'quota' });
  await assert.rejects(run(failing(400, { details: [{ reason: 'API_KEY_INVALID' }] })), { code: 'key' });
  await assert.rejects(run(async () => ({ ok: true, status: 200, json: async () => ({}) })), { code: 'not_found' });
  await assert.rejects(run(async () => { throw new Error('rede'); }), { code: 'youtube' });
  await assert.rejects(importChannel('youtube.com/watch?v=1', { key: 'k' }), { code: 'url' });
  await assert.rejects(importChannel('youtube.com/@canal', { key: '' }), { code: 'not_configured' });
});

test('função recusa pedidos de outros sites', async () => {
  const response = await GET(new Request('http://x/api/channel?url=a', { headers: { 'sec-fetch-site': 'cross-site' } }));
  assert.equal(response.status, 403);
});
