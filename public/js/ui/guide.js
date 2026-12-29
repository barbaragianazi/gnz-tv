// Grade horizontal. Cada programa é um botão posicionado pelo horário.
import { programsBetween } from '../core/schedule.js';
import { $, el, hhmm, isTv } from './dom.js';

const MINUTE = 60000;
const PAST = 10 * MINUTE;
const FUTURE = 150 * MINUTE;
const REBUILD = 10 * MINUTE;

export function createGuide({ onTune, onPick }) {
  const root = $('guide');
  let channels = [];
  let builtAt = 0;
  let start = 0;
  let perMinute = 40;
  let line = null;

  const x = (time) => ((time - start) / MINUTE) * perMinute;

  function pick(channel, program) {
    const now = Date.now();
    // No ar agora: sintoniza. Qualquer outro: sob demanda, desde o início.
    if (program.start <= now && now < program.end) onTune(channel);
    else onPick(channel, program.index);
  }

  function build() {
    const now = Date.now();
    const oldStart = start;
    const oldScroll = root.scrollLeft;
    const focusedKey = root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    perMinute = (isTv() ? 2.6 : 2.5) * parseFloat(getComputedStyle(document.documentElement).fontSize);
    builtAt = now;
    start = Math.floor((now - PAST) / MINUTE) * MINUTE;
    const end = start + PAST + FUTURE;
    const width = `${x(end)}px`;

    const ticks = el('div', { class: 'guide-track' });
    ticks.style.width = width;
    for (let t = Math.ceil(start / (15 * MINUTE)) * 15 * MINUTE; t < end; t += 15 * MINUTE) {
      const tick = el('span', { class: 'guide-tick', text: hhmm(t) });
      tick.style.left = `${x(t)}px`;
      ticks.append(tick);
    }

    const inner = el('div', { class: 'guide-inner' }, el('div', { class: 'guide-times' }, el('div', { class: 'guide-corner' }), ticks));
    inner.style.width = `calc(var(--guide-label) + ${width})`;

    for (const channel of channels) {
      const label = el('button', { class: 'guide-channel', 'data-channel': channel.id, 'data-key': channel.id, onclick: () => onTune(channel) },
        el('span', { text: channel.name }));
      const track = el('div', { class: 'guide-track' });
      track.style.width = width;
      for (const program of programsBetween(channel.videos, start, end)) {
        const left = Math.max(0, x(program.start));
        const button = el('button', {
          class: 'program', 'data-start': program.start, 'data-end': program.end,
          'data-key': `${channel.id}@${program.start}`, title: program.video.title,
          onclick: () => pick(channel, program),
        }, el('span', { text: program.video.title }), el('small', { text: hhmm(program.start) }));
        button.style.left = `${left}px`;
        button.style.width = `${Math.min(x(program.end), x(end)) - left - 3}px`;
        track.append(button);
      }
      inner.append(el('div', { class: 'guide-row', 'data-nav-row': true }, label, track));
    }
    line = el('div', { class: 'guide-now' });
    inner.append(line);
    root.replaceChildren(inner);

    if (oldStart) root.scrollLeft = oldScroll - ((start - oldStart) / MINUTE) * perMinute;
    if (focusedKey) {
      const target = root.querySelector(`[data-key="${CSS.escape(focusedKey)}"]`) || root.querySelector('.guide-channel');
      if (target) target.focus({ preventScroll: true });
    }
    update();
  }

  function update() {
    const now = Date.now();
    if (!line) return;
    if (now - builtAt > REBUILD) return build();
    line.style.left = `calc(var(--guide-label) + ${x(now)}px)`;
    for (const node of root.querySelectorAll('.program')) {
      node.classList.toggle('airing', node.dataset.start <= now && now < node.dataset.end);
      node.classList.toggle('past', node.dataset.end <= now);
    }
  }

  let resizeTimer;
  let lastWidth = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === lastWidth) return;
    lastWidth = innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { start = 0; build(); }, 200);
  });

  return {
    element: root,
    update,
    setChannels(list) { channels = list; build(); },
    setCurrent(channel) {
      for (const node of root.querySelectorAll('.guide-channel')) {
        node.setAttribute('aria-current', String(!!channel && node.dataset.channel === channel.id));
      }
    },
  };
}
