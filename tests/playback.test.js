import test from 'node:test';
import assert from 'node:assert/strict';
import { ANCHOR } from '../public/js/core/schedule.js';
import { Playback } from '../public/js/player/playback.js';

const channel = { id: 'c', videos: ['a', 'b', 'c'].map((id) => ({ id, duration: 100 })) };

function setup(t, seconds = 30) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const clock = { time: ANCHOR + seconds * 1000 };
  const calls = [];
  const fake = { time: 0, getTime: () => fake.time, getDuration: () => 100 };
  for (const m of ['load', 'play', 'pause', 'stop', 'mute', 'unmute']) fake[m] = (...a) => calls.push([m, ...a]);
  const p = new Playback({ now: () => clock.time });
  p.attach(fake);
  p.tune(channel);
  const wait = (s) => { clock.time += s * 1000; t.mock.timers.tick(s * 1000); };
  return { p, calls, clock, fake, wait, last: () => calls.at(-1) };
}

test('modo TV começa no ponto da programação', (t) => {
  const { last } = setup(t, 130);
  assert.deepEqual(last(), ['load', 'b', 30]);
});

test('próximo/anterior saem da grade e voltar recalcula', (t) => {
  const { p, last, wait } = setup(t);
  p.step(1);
  assert.deepEqual([p.mode, ...last()], ['demand', 'load', 'b', 0]);
  p.step(-1); p.step(-1);
  assert.deepEqual(last(), ['load', 'c', 0]);
  wait(90);
  p.returnToSchedule();
  assert.deepEqual([p.mode, ...last()], ['tv', 'load', 'b', 20]);
});

test('fim do vídeo: sob demanda segue a lista; TV volta ao relógio', (t) => {
  const { p, last, wait } = setup(t);
  p.step(1); p.handleState(1); wait(100); p.handleState(0);
  assert.deepEqual([p.mode, ...last()], ['demand', 'load', 'c', 0]);
  p.returnToSchedule(); p.handleState(1); wait(75); p.handleState(0);
  assert.deepEqual([p.mode, ...last()], ['tv', 'load', 'c', 5]);
});

test('TV: vídeo que acaba antes do horário não entra em ciclo', (t) => {
  const { p, last, wait } = setup(t);
  p.handleState(1); wait(10); p.handleState(0);
  assert.deepEqual(last(), ['load', 'b', 0]);
});

test('nos segundos finais, sintoniza o próximo programa', (t) => {
  const { last } = setup(t, 98);
  assert.deepEqual(last(), ['load', 'b', 0]);
});

test('erro pula o vídeo; todos com erro param com aviso', (t) => {
  const { p, last, wait, calls } = setup(t);
  p.handleError(150); wait(3);
  assert.deepEqual([p.mode, ...last()], ['tv', 'load', 'b', 0]);
  p.handleError(100); wait(3);
  p.handleError(100); wait(3);
  assert.match(p.notice.text, /Nenhum vídeo/);
  const count = calls.length;
  wait(60);
  assert.equal(calls.length, count);
});

test('erro 153 não sai pulando vídeos', (t) => {
  const { p, calls, wait } = setup(t);
  const count = calls.length;
  p.handleError(153); wait(10);
  assert.equal(calls.length, count);
});

test('autoplay bloqueado: tenta sem som e avisa', (t) => {
  const { p, calls } = setup(t);
  p.handleAutoplayBlocked();
  assert.deepEqual(calls.slice(-2), [['mute'], ['play']]);
  p.handleState(1);
  assert.equal(p.notice.type, 'muted');
  p.toggleMute();
  assert.deepEqual([p.muted, p.notice], [false, null]);
});

test('atraso em relação à grade', (t) => {
  const { p, fake, wait } = setup(t);
  fake.time = 30; p.handleState(1);
  assert.equal(p.drift, 0);
  p.handleState(2); wait(40);
  assert.equal(p.drift, 40);
});

test('player escondido não toca; na volta, ressincroniza', (t) => {
  const { p, last, wait } = setup(t);
  p.handleState(1); p.suspend();
  assert.deepEqual(last(), ['pause']);
  p.handleState(1);
  assert.deepEqual(last(), ['pause']);
  p.handleState(2); wait(40); p.resume();
  assert.deepEqual(last(), ['load', 'a', 70]);
});

test('pausado pelo usuário continua pausado na volta', (t) => {
  const { p, last } = setup(t);
  p.handleState(1); p.handleState(2); p.suspend(); p.resume();
  assert.deepEqual(last(), ['pause']);
});

test('erro 5 tenta de novo uma vez antes de pular', (t) => {
  const { p, last, wait } = setup(t);
  p.handleError(5); wait(3);
  assert.deepEqual(last(), ['load', 'a', 33]);
  p.handleError(5); wait(3);
  assert.deepEqual(last(), ['load', 'b', 0]);
});

test('Reproduzir recarrega um vídeo que travou antes de começar', (t) => {
  const { p, last, wait } = setup(t);
  wait(9);
  assert.equal(p.notice.type, 'blocked');
  p.togglePlay();
  assert.deepEqual(last(), ['load', 'a', 39]);
});

test('trocar os dados do canal não interrompe o vídeo atual', (t) => {
  const { p, calls } = setup(t);
  const count = calls.length;
  p.replaceChannel({ id: 'c', videos: [{ id: 'novo', duration: 100 }, ...channel.videos] });
  assert.deepEqual([p.index, p.video.id, calls.length], [1, 'a', count]);
  p.replaceChannel({ id: 'c', videos: [{ id: 'outro', duration: 100 }] });
  assert.equal(calls.at(-1)[1], 'outro');
});

test('vídeo escolhido antes de o player ficar pronto é mantido', () => {
  const calls = [];
  const p = new Playback({ now: () => ANCHOR + 30000 });
  p.tune(channel);
  p.step(1);
  p.attach({ load: (...a) => calls.push(a), getTime: () => 0, getDuration: () => 100 });
  p.clearTimers();
  assert.deepEqual([p.mode, calls], ['demand', [['b', 0]]]);
});

test('som bloqueado: não impede recolher, e ligar o som no YouTube tira o aviso', (t) => {
  const { p } = setup(t);
  p.handleAutoplayBlocked(); p.handleState(1);
  assert.deepEqual([p.notice.type, p.hasProblem], ['muted', false]);
  p.syncMuted(false); // o player ainda não confirmou o mute()
  assert.equal(p.notice.type, 'muted');
  p.syncMuted(true); p.syncMuted(false);
  assert.deepEqual([p.muted, p.notice], [false, null]);
  p.handleError(150);
  assert.equal(p.hasProblem, true);
});
