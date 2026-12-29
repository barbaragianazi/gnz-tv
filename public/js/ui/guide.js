// Guia em forma de catálogo: uma faixa por canal, com a capa grande do que está
// no ar e, ao lado, as capas dos próximos programas. Uma régua de horário não serve aqui: os vídeos têm
// de 2 minutos a mais de 1 hora, e os curtos ficariam ilegíveis.
import { programsFrom } from '../core/schedule.js';
import { isNew } from '../core/lineup.js';
import { mapWheelToHorizontal } from '../nav/wheel.js';
import { dragToScroll } from '../nav/drag.js';
import { createActiveRow } from './active-row.js';
import { $, avatar, cover, el, hhmm, isTv } from './dom.js';

const PER_CHANNEL = 12;

export function createGuide({ onTune, onPick, wheelEnabled }) {
  const root = $('guide');
  let rows = []; // { channel, node, track, programs }
  let showSections = false;
  let emptyText = '';
  let currentId = null;
  let openId = null; // canal da linha aberta antes de refazer o guia

  function pick(channel, program) {
    const now = Date.now();
    // No ar agora: sintoniza. Qualquer outro: sob demanda, desde o início.
    if (program.start <= now && now < program.end) onTune(channel);
    else onPick(channel, program.index);
  }

  function card(channel, program, airing) {
    const { video } = program;
    // Por categoria, o cartão também diz de qual canal é o vídeo.
    const when = channel.kind === 'mix'
      ? `${airing ? `Até ${hhmm(program.end)}` : hhmm(program.start)}, ${video.author}`
      : airing ? `No ar até ${hhmm(program.end)}` : hhmm(program.start);
    return el('button', {
      class: airing ? 'program airing' : 'program', 'data-key': `${channel.id}@${program.start}`,
      onclick: () => pick(channel, program),
    },
    el('span', { class: 'cover' }, cover(video.id, airing),
      isNew(video) ? el('b', { class: 'new', text: 'Novo' }) : '',
      airing ? el('i', { class: 'progress' }) : ''),
    el('span', { class: 'program-text' },
      el('span', { class: 'program-title', text: video.title }),
      el('small', { text: when }),
      video.description && !channel.simulated ? el('span', { class: 'program-about', text: video.description }) : ''));
  }

  function fillRow(row) {
    const { channel, track } = row;
    const active = document.activeElement;
    const position = [...track.children].indexOf(active);
    const key = position >= 0 ? active.dataset.key : null;
    const scrolled = track.scrollLeft;
    const hadCards = track.children.length > 1;
    const step = hadCards ? track.children[1].offsetLeft - track.children[0].offsetLeft : 0;
    row.programs = programsFrom(channel.videos, Date.now(), PER_CHANNEL, channel.anchor);
    track.replaceChildren(...row.programs.map((p, i) => card(channel, p, i === 0)));
    // O primeiro cartão saiu: recua um passo para nada pular na tela.
    if (hadCards && scrolled > 0) track.scrollLeft = scrolled - step;
    if (key) {
      const target = [...track.children].find((n) => n.dataset.key === key) || track.children[0];
      if (target) target.focus({ preventScroll: true });
    }
  }

  function build(channels) {
    const focusedKey = root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const open = rows.find((r) => r.node.classList.contains('active'));
    openId = open ? open.channel.id : null;
    rows = channels.map((channel) => {
      const track = el('div', { class: 'guide-track' });
      const details = [channel.details, channel.simulated && 'simulado'].filter(Boolean).join(', ');
      const label = el('button', { class: 'guide-channel', 'data-key': channel.id, onclick: () => onTune(channel) },
        avatar(channel), el('span', { class: 'guide-label' }, el('span', { class: 'guide-name', text: channel.name }), details ? el('small', { text: details }) : ''));
      const row = { channel, track, label, node: el('div', { class: 'guide-row', 'data-nav-row': true }, label, track) };
      if (!isTv()) dragToScroll(track);
      mapWheelToHorizontal(track, { enabled: wheelEnabled });
      fillRow(row);
      return row;
    });
    // Com mais de uma categoria, cada grupo de canais ganha um título.
    root.replaceChildren(...rows.flatMap((r, i) => {
      const first = showSections && (!i || rows[i - 1].channel.section !== r.channel.section);
      return first ? [el('h2', { class: 'guide-group', text: r.channel.section }), r.node] : [r.node];
    }));
    if (!rows.length) {
      root.replaceChildren(el('p', { class: 'hint', text: emptyText }));
    }
    if (focusedKey) {
      const target = root.querySelector(`[data-key="${CSS.escape(focusedKey)}"]`) || root.querySelector('.guide-channel');
      if (target) target.focus({ preventScroll: true });
    }
    markCurrent(true);
    update();
  }

  const activeRow = createActiveRow({ root });

  function markCurrent(rebuilt) {
    for (const { channel, node, label } of rows) {
      node.classList.toggle('current', channel.id === currentId);
      label.setAttribute('aria-current', String(channel.id === currentId));
    }
    // Refeito o guia, mantém aberta a linha que já estava em uso.
    const row = (rebuilt && rows.find((r) => r.channel.id === openId)) || rows.find((r) => r.channel.id === currentId) || rows[0];
    if (row) activeRow.follow(row.node);
  }

  // Mostra o sombreado enquanto houver canais escondidos abaixo.
  const markMore = () => root.parentElement.classList.toggle('more', root.scrollHeight - root.clientHeight - root.scrollTop > 8);
  root.addEventListener('scroll', markMore, { passive: true });

  function update() {
    const now = Date.now();
    for (const row of rows) {
      if (!row.programs.length) continue;
      if (now >= row.programs[0].end) fillRow(row);
      const { start, end } = row.programs[0];
      row.track.querySelector('.progress').style.transform = `scaleX(${((now - start) / (end - start)).toFixed(4)})`;
    }
    markMore();
  }

  return {
    element: root,
    update,
    setChannels(list, { withSections, empty }) { showSections = withSections; emptyText = empty; build(list); },
    setCurrent(channel) {
      const id = channel ? channel.id : null;
      if (id === currentId) return;
      currentId = id;
      markCurrent();
    },
  };
}
