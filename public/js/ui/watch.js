// Informações do que está tocando e controles.
import { programAt, programsFrom } from '../core/schedule.js';
import { isNew } from '../core/lineup.js';
import { DRIFT_LIMIT } from '../player/playback.js';
import { $, avatar, el, setText, showNotice, hhmm, duration } from './dom.js';

const IDENT_MIN = 1500;
const IDENT_MAX = 4000;

export function createWatch({ playback, onChannelStep, onFullscreen }) {
  let listKey = '';
  let identId = null;    // canal já apresentado
  let identUntil = 0;

  const click = (id, action) => $(id).addEventListener('click', action);
  click('btn-play', () => playback.togglePlay());
  click('btn-prev', () => playback.step(-1));
  click('btn-next', () => playback.step(1));
  click('btn-ch-prev', () => onChannelStep(-1));
  click('btn-ch-next', () => onChannelStep(1));
  click('btn-mute', () => playback.toggleMute());
  click('btn-return', () => playback.returnToSchedule());
  click('btn-fullscreen', onFullscreen);

  /** Troca o ícone e o nome do botão (o nome aparece ao focar). */
  function setIcon(id, icon, label) {
    const use = $(id).querySelector('use');
    if (use.getAttribute('href') !== `#${icon}`) use.setAttribute('href', `#${icon}`);
    setText($(id).querySelector('.tip'), label);
  }

  /** Esconder um botão focado perderia o foco: passa para Reproduzir. */
  function toggle(id, visible) {
    const node = $(id);
    if (node.hidden === !visible) return;
    if (!visible && document.activeElement === node) $('btn-play').focus({ preventScroll: true });
    node.hidden = !visible;
  }

  function renderUpNext(channel) {
    const now = Date.now();
    const list = channel ? programsFrom(channel.videos, now, 9, channel.anchor).slice(1) : [];
    const key = list.map((p) => p.start).join() + (channel ? channel.id : '');
    if (key === listKey) return;
    listKey = key;
    $('up-next').replaceChildren(...list.map((p) => el('button', { onclick: () => playback.playOnDemand(channel, p.index) },
      el('span', { class: 'muted', text: hhmm(p.start) }), el('span', {}, isNew(p.video) ? el('b', { class: 'new', text: 'Novo' }) : '', p.video.title,
        channel.kind === 'mix' ? el('small', { text: p.video.author }) : ''))));
  }

  // Ao trocar de canal, o nome aparece grande no lugar das informações, nunca
  // sobre o vídeo. Fica até o vídeo começar, entre 1,5 e 4 segundos.
  function renderIdent({ channel, started, notice }) {
    const id = channel ? channel.id : null;
    if (id !== identId) {
      identId = id;
      identUntil = id ? Date.now() + IDENT_MAX : 0;
      if (id) {
        $('ident').replaceChildren(avatar(channel), el('div', {},
          el('strong', { class: channel.name.length > 16 ? 'long' : '', text: channel.name }), el('small', { text: channel.details || channel.section })));
        setTimeout(render, IDENT_MIN);
        setTimeout(render, IDENT_MAX);
      }
    }
    const left = identUntil - Date.now();
    const show = left > 0 && !notice && !(started && left <= IDENT_MAX - IDENT_MIN);
    if (!show) identUntil = 0;
    if ($('ident').hidden !== !show) {
      $('ident').hidden = !show;
      $('now-info').classList.toggle('introducing', show);
    }
  }

  function render() {
    renderIdent(playback);
    const { channel, video, mode, notice } = playback;
    renderUpNext(channel);
    const hasChannel = !!channel;
    for (const node of document.querySelectorAll('.controls button')) {
      node.disabled = !hasChannel && node.id !== 'btn-fullscreen';
    }
    if (!channel || !video) {
      $('mode-badge').hidden = true;
      $('now-new').hidden = true;
      setText($('now-channel'), '');
      setText($('now-title'), 'Nenhum canal');
      setText($('now-meta'), 'Abra Canais para adicionar um, ou restaure os de demonstração em Ajustes.');
      setText($('now-next'), '');
      toggle('btn-return', false);
      return showNotice($('notice'), null);
    }

    const drift = playback.drift;
    const late = Math.abs(drift) > DRIFT_LIMIT;
    const live = mode === 'tv' && !late;
    const badge = $('mode-badge');
    badge.hidden = false;
    badge.classList.toggle('off', !live);
    setText(badge, live ? 'No ar' : mode === 'demand' ? 'Sob demanda' : drift > 0 ? 'Atrasado' : 'Adiantado');
    setText($('now-channel'), channel.name);
    setText($('now-title'), video.title);
    $('now-new').hidden = !isNew(video);
    setText($('now-meta'), `${video.author}, ${duration(video.duration)}${channel.simulated ? '. Vídeo simulado, não é do canal cadastrado.' : ''}`);

    const airing = programAt(channel.videos, Date.now(), channel.anchor);
    const next = programAt(channel.videos, airing.end, channel.anchor);
    setText($('now-next'), mode === 'demand'
      ? `Fora da programação. No ar agora: ${airing.video.title}`
      : late ? `${duration(Math.abs(drift))} ${drift > 0 ? 'atrás' : 'à frente'} da programação`
        : `A seguir, ${hhmm(next.start)}: ${next.video.title}`);

    toggle('btn-return', !live);
    $('btn-mute').classList.toggle('attention', !!notice && notice.type === 'muted');
    if (playback.isPlaying) setIcon('btn-play', 'i-pause', 'Pausar');
    else setIcon('btn-play', 'i-play', 'Reproduzir');
    if (playback.muted) setIcon('btn-mute', 'i-muted', 'Ativar som');
    else setIcon('btn-mute', 'i-sound', 'Silenciar');
    showNotice($('notice'), notice && notice.text);
  }

  playback.addEventListener('change', render);

  return {
    render,
    /** Os dados dos canais mudaram: redesenha a lista de próximos. */
    refresh() { listKey = ''; render(); },
    /** A apresentação do canal ainda está na tela? */
    get introducing() { return !$('ident').hidden; },
  };
}
