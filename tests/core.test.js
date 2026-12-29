import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ANCHOR, programAt, programsBetween } from '../public/js/core/schedule.js';
import { buildLineup, buildMixes, isNew } from '../public/js/core/lineup.js';
import { parseChannelUrl } from '../public/js/core/youtube-url.js';
import { createRepository } from '../public/js/data/repository.js';
import { normalize, search } from '../public/js/core/search.js';
import { pickNext } from '../public/js/nav/spatial.js';
import { wheelPixels } from '../public/js/nav/wheel.js';
import { ImmersiveTimer } from '../public/js/nav/immersive.js';

const videos = [{ id: 'a', duration: 100 }, { id: 'b', duration: 50 }];
const at = (s) => programAt(videos, ANCHOR + s * 1000);

test('programação: índice, offset, limite e repetição', () => {
  assert.deepEqual([at(0).index, at(0).offset], [0, 0]);
  assert.deepEqual([at(99).index, at(99).offset], [0, 99]);
  assert.deepEqual([at(100).index, at(100).offset], [1, 0]);
  assert.deepEqual([at(160).index, at(160).offset], [0, 10]);
  assert.deepEqual([at(-10).index, at(-10).offset], [1, 40]);
  assert.equal(programAt([], ANCHOR), null);
});

test('programação: grade contínua, sem buracos', () => {
  const list = programsBetween(videos, ANCHOR + 30000, ANCHOR + 400000);
  for (let i = 1; i < list.length; i++) assert.equal(list[i].start, list[i - 1].end);
  assert.ok(list[0].start <= ANCHOR + 30000 && list.at(-1).end >= ANCHOR + 400000);
});

test('URL: formatos aceitos', () => {
  const id = 'UC' + 'a'.repeat(22);
  const cases = {
    'youtube.com/@nomedocanal': 'https://www.youtube.com/@nomedocanal',
    'https://www.youtube.com/@nome.canal/videos?x=1': 'https://www.youtube.com/@nome.canal',
    [`https://m.youtube.com/channel/${id}`]: `https://www.youtube.com/channel/${id}`,
    'youtube.com/c/NomeDoCanal': 'https://www.youtube.com/c/NomeDoCanal',
    ' http://youtube.com/user/nome ': 'https://www.youtube.com/user/nome',
    'youtube.com/@jo%C3%A3o': 'https://www.youtube.com/@joão',
  };
  for (const [input, url] of Object.entries(cases)) assert.equal(parseChannelUrl(input).url, url, input);
});

test('URL: formatos recusados', () => {
  for (const bad of ['', 'abc', 'https://youtube.com', 'https://youtube.com.evil.com/@abcd', 'https://vimeo.com/@abcd',
    'javascript:alert(1)', 'youtu.be/aqz-KE-bpKQ', 'youtube.com/watch?v=aqz-KE-bpKQ', 'youtube.com/channel/123',
    'youtube.com/c/', 'youtube.com/playlist?list=1', 'youtube.com/%E0%A4%A']) {
    const result = parseChannelUrl(bad);
    assert.equal(result.ok, false, bad);
    assert.ok(result.error);
  }
});

const noKey = async () => { throw Object.assign(new Error('sem chave'), { code: 'not_configured' }); };
function repo(importChannel = noKey, now) {
  const map = new Map();
  const storage = { get: async (k) => JSON.parse(map.get(k) || 'null'), set: async (k, v) => void map.set(k, JSON.stringify(v)) };
  return createRepository({ storage, importChannel, now, demoChannels: [{ id: 'd1', name: 'Demo', videos }] });
}

test('repositório: adicionar, editar, duplicar, excluir e restaurar', async () => {
  const r = repo();
  const c = await r.addChannel({ url: 'youtube.com/@canal', name: '' });
  assert.equal(c.name, '@canal');
  await assert.rejects(r.addChannel({ url: 'https://youtube.com/@CANAL' }), /já está cadastrado/);
  await r.updateChannel(c.id, { url: 'youtube.com/@canal', name: 'Novo' });
  let list = await r.getChannels();
  assert.deepEqual(list.map((x) => x.name), ['Demo', 'Novo']);
  assert.ok(list[1].videos.length > 0);
  await r.updateChannel('d1', { name: 'Outro' });
  assert.equal((await r.getChannels())[0].name, 'Outro');
  await r.deleteChannel('d1');
  await r.deleteChannel(c.id);
  assert.equal((await r.getChannels()).length, 0);
  await r.restoreDemos();
  list = await r.getChannels();
  assert.deepEqual(list.map((x) => x.name), ['Demo']);
});

test('repositório: importa, renova e descarta após 30 dias', async () => {
  let time = 1e12;
  let fail = null;
  let batch = [{ id: 'v1', duration: 10 }];
  const r = repo(async () => { if (fail) throw fail; return { youtubeId: 'UC1', title: 'Real', banner: null, videos: batch }; }, () => time);
  const c = await r.addChannel({ url: 'youtube.com/@canal' });
  assert.equal(c.name, 'Real');
  const get = async () => (await r.getChannels())[1];
  assert.deepEqual([(await get()).simulated, (await get()).videos[0].id], [false, 'v1']);
  await assert.rejects(r.addChannel({ url: 'youtube.com/c/outroLink' }), /já está cadastrado/);
  assert.deepEqual(await r.getStaleIds(), []);
  time += 13 * 3600000;
  assert.deepEqual(await r.getStaleIds(), [c.id]);
  batch = [{ id: 'v2', duration: 10 }];
  assert.equal(await r.refreshChannel(c.id), true);
  assert.equal((await get()).videos[0].id, 'v2');
  fail = Object.assign(new Error('Cota'), { code: 'quota' });
  await assert.rejects(r.addChannel({ url: 'youtube.com/@novo' }), /Cota/);
  assert.equal((await r.getChannels()).length, 2);
  time += 30 * 86400000;
  assert.equal((await get()).simulated, true);
});

test('dados de demonstração são coerentes', async () => {
  const { channels } = JSON.parse(await readFile(new URL('../public/data/demo-channels.json', import.meta.url), 'utf8'));
  assert.ok(channels.length >= 2);
  for (const c of channels) {
    assert.ok(c.videos.length >= 2);
    for (const v of c.videos) {
      assert.match(v.id, /^[\w-]{11}$/);
      assert.ok(Number.isInteger(v.duration) && v.duration > 0);
    }
  }
});

test('navegação espacial prefere o vizinho alinhado', () => {
  const box = (name, left, top) => ({ name, rect: { left, top, right: left + 10, bottom: top + 10 } });
  const items = [box('direita', 20, 0), box('diagonal', 15, 30), box('baixo', 0, 40)];
  const from = { left: 0, top: 0, right: 10, bottom: 10 };
  assert.equal(pickNext(from, items, 'right').name, 'direita');
  assert.equal(pickNext(from, items, 'down').name, 'baixo');
  assert.equal(pickNext(from, items, 'left'), null);
});

test('roda: unidades de deltaMode', () => {
  assert.equal(wheelPixels({ deltaMode: 0, deltaY: 100 }, 800), 100);
  assert.equal(wheelPixels({ deltaMode: 1, deltaY: 3 }, 800), 96);
  assert.equal(wheelPixels({ deltaMode: 2, deltaY: -1 }, 800), -800);
});

test('imersivo: recolhe, respeita impedimento e restaura', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let allowed = false;
  const changes = [];
  const timer = new ImmersiveTimer({ canCollapse: () => allowed, onChange: (v) => changes.push(v) });
  timer.activity('teste');
  t.mock.timers.tick(5000);
  assert.deepEqual(changes, []);
  allowed = true;
  t.mock.timers.tick(4000);
  timer.activity('teclado');
  t.mock.timers.tick(4999);
  assert.deepEqual(changes, []);
  t.mock.timers.tick(1);
  assert.deepEqual(changes, [true]);
  assert.equal(timer.activity('mouse'), true);
  assert.deepEqual(changes, [true, false]);
});

test('vídeos novos vêm todos primeiro, em ordem estável', () => {
  const now = Date.UTC(2026, 5, 20);
  const make = (id, days) => ({ id, duration: 60, publishedAt: new Date(now - days * 86400000).toISOString() });
  const list = [make('n2', 6), make('n1', 1), ...Array.from({ length: 12 }, (_, i) => make(`v${i}`, 8 + i))];
  const lineup = buildLineup(list, { seed: 's', now }).map((v) => v.id);
  assert.deepEqual(lineup.slice(0, 2), ['n1', 'n2']);
  assert.equal(new Set(lineup).size, 14);
  assert.equal(lineup.length, 14);
  assert.deepEqual(buildLineup(list, { seed: 's', now }).map((v) => v.id), lineup);
  assert.ok(!isNew({ id: 'demo' }) && !isNew(make('f', -1), now));
});

test('programação recomeça na âncora do canal', () => {
  const anchor = ANCHOR + 12345000;
  assert.deepEqual([programAt(videos, anchor, anchor).index, programAt(videos, anchor, anchor).offset], [0, 0]);
  const list = programsBetween(videos, anchor, anchor + 300000, anchor);
  assert.deepEqual(list.map((p) => p.index), [0, 1, 0, 1]);
  assert.equal(programAt(videos, ANCHOR, null).index, 0);
});

test('seções: agrupa canais, normaliza o nome e deixa Outros por último', async () => {
  const r = repo();
  await r.addChannel({ url: 'youtube.com/@aaaa', section: ' tecnologia ' });
  await r.addChannel({ url: 'youtube.com/@bbbb' });
  const c = await r.addChannel({ url: 'youtube.com/@cccc', section: 'Tecnologia' });
  assert.deepEqual((await r.getChannels()).map((x) => x.section), ['Tecnologia', 'Tecnologia', 'Outros', 'Outros']);
  await r.updateChannel(c.id, { url: c.url, name: 'C', section: 'Culinária' });
  await r.updateChannel('d1', { name: 'Demo', section: 'Culinária' });
  assert.deepEqual((await r.getChannels()).map((x) => x.section), ['Culinária', 'Culinária', 'Tecnologia', 'Outros']);
});

test('repositório: guarda a foto do canal e a busca para canais antigos', async () => {
  const map = new Map([['channels', { user: [{ id: 'x', url: 'https://www.youtube.com/@x', name: 'X', youtubeId: 'UCx', title: 'X', fetchedAt: 1000, videos: [{ id: 'v', duration: 9 }] }] }]]);
  const storage = { get: async (k) => map.get(k) || null, set: async (k, v) => void map.set(k, v) };
  let photo = 'https://yt3.ggpht.com/a';
  let banner = 'https://yt3.googleusercontent.com/b';
  const r = createRepository({ storage, demoChannels: [], now: () => 2000, importChannel: async () => ({ youtubeId: 'UCx', title: 'X', photo, banner, videos: [{ id: 'v', duration: 9 }] }) });
  assert.deepEqual(await r.getStaleIds(), ['x']);
  await r.refreshChannel('x');
  assert.equal((await r.getChannels())[0].photo, photo);
  assert.equal((await r.getChannels())[0].banner, banner);
  banner = null;
  photo = undefined; // canal sem foto não pode ser buscado de novo a cada hora
  await r.refreshChannel('x');
  assert.deepEqual([(await r.getChannels())[0].photo, await r.getStaleIds()], [null, []]);
});

test('categorias: alternam um vídeo de cada canal', () => {
  const make = (name, section, count, extra) => ({ kind: 'user', name, section, anchor: 5, videos: Array.from({ length: count }, (_, i) => ({ id: `${name}${i}`, author: 'yt', duration: 9 })), ...extra });
  const list = [make('a', 'Psicologia', 8), make('b', 'Psicologia', 6, { anchor: 9 }), make('c', 'Psicologia', 1), make('s', 'Psicologia', 3, { simulated: true }), make('d', 'Música', 2), make('o', 'Outros', 2)];
  const mixes = buildMixes(list, 'Outros');
  assert.deepEqual(mixes.map((m) => [m.name, m.details]), [['Psicologia', '3 canais'], ['Música', 'Só d']]);
  const ids = mixes[0].videos.map((v) => v.id);
  assert.deepEqual(ids.slice(0, 5), ['a0', 'b0', 'c0', 'a1', 'b1']);
  assert.deepEqual(ids.slice(-2), ['a7', 'b1']);           // b recomeça para seguir alternando
  assert.equal(ids.filter((id) => id === 'c0').length, 2); // vídeo único não toca em toda rodada
  assert.ok(ids.every((id, i) => id !== ids[i + 1] && id[0] !== 's'));
  assert.deepEqual([mixes[0].anchor, mixes[0].videos[0].author], [9, 'a']);
  assert.deepEqual(mixes[1].videos.map((v) => v.id), ['d0', 'd1']);
});

const library = [
  { id: 'c1', name: 'Manual do Mundo', section: 'Ciência', videos: [
    { id: 'v1', title: 'Como fazer um vulcão', author: 'Manual do Mundo', duration: 10, publishedAt: '2026-01-01T00:00:00Z' },
    { id: 'v2', title: 'Pão de queijo na airfryer', author: 'Manual do Mundo', duration: 10, publishedAt: '2026-02-01T00:00:00Z' }] },
  { id: 'c2', name: '@cozinhafacil', section: 'Culinária', videos: [
    { id: 'v3', title: 'Bolo simples', author: 'x', duration: 10, description: 'Serve com pão de queijo.' },
    { id: 'v1', title: 'Como fazer um vulcão', author: 'x', duration: 10 }] },
  { id: 'c3', name: 'Simulado', section: 'Outros', simulated: true, videos: [{ id: 'v9', title: 'Vulcão falso', duration: 10 }] },
];
const found = (query) => { const r = search(library, query); return [r.channels.map((c) => c.id), r.videos.map((v) => v.video.id)]; };

test('busca: ignora acentos, maiúsculas, pontuação e palavras de ligação', () => {
  assert.equal(normalize('  Pão, de QUEIJO!'), 'pao de queijo');
  assert.deepEqual(found('Vulcao.'), [[], ['v1']]); // sem repetir, e sem o simulado
  assert.deepEqual(found('queijo da airfryer'), [[], ['v2']]);
});

test('busca: título antes da descrição, e a posição serve para tocar', () => {
  assert.deepEqual(found('pão de queijo'), [[], ['v2', 'v3']]);
  const { channel, index } = search(library, 'pão de queijo').videos[0];
  assert.equal(channel.videos[index].id, 'v2');
});

test('busca: canal pelo nome, pelo nome ditado separado e pela categoria', () => {
  assert.deepEqual(found('manual mundo'), [['c1'], ['v2', 'v1']]);
  assert.deepEqual(found('cozinha fácil')[0], ['c2']);
  assert.deepEqual(found('culinaria')[0], ['c2']);
  assert.deepEqual(found(' . '), [[], []]);
  assert.deepEqual(found('inexistente'), [[], []]);
});
