// Informações do que está tocando, controles e lista de canais.
import { programAt, programsBetween } from '../core/schedule.js';
import { DRIFT_LIMIT } from '../player/playback.js';
import { $, el, setText, showNotice, hhmm, duration } from './dom.js';

export function createWatch({ playback, onTune, onChannelStep, onFullscreen }) {
  let channels = [];
  let listKey = '';

  const click = (id, action) => $(id).addEventListener('click', action);
  click('btn-play', () => playback.togglePlay());
  click('btn-prev', () => playback.step(-1));
  click('btn-next', () => playback.step(1));
  click('btn-ch-prev', () => onChannelStep(-1));
  click('btn-ch-next', () => onChannelStep(1));
  click('btn-mute', () => playback.toggleMute());
  click('btn-return', () => playback.returnToSchedule());
  click('btn-fullscreen', onFullscreen);

  /** Esconder um botão focado perderia o foco: passa para Reproduzir. */
  function toggle(id, visible) {
    const node = $(id);
    if (node.hidden === !visible) return;
    if (!visible && document.activeElement === node) $('btn-play').focus({ preventScroll: true });
    node.hidden = !visible;
  }

  function renderUpNext(channel) {
    const now = Date.now();
    const list = channel ? programsBetween(channel.videos, now, now + 3 * 3600000).slice(1, 6) : [];
    const key = list.map((p) => p.start).join() + (channel ? channel.id : '');
    if (key === listKey) return;
    listKey = key;
    $('up-next').replaceChildren(...list.map((p) => el('button', { onclick: () => playback.playOnDemand(channel, p.index) },
      el('span', { class: 'muted', text: hhmm(p.start) }), el('span', { text: p.video.title }))));
  }

  function render() {
    const { channel, video, mode, notice } = playback;
    renderUpNext(channel);
    for (const node of $('channel-list').children) {
      node.setAttribute('aria-pressed', String(!!channel && node.dataset.channel === channel.id));
    }
    const hasChannel = !!channel;
    for (const node of document.querySelectorAll('.controls button')) {
      node.disabled = !hasChannel && node.id !== 'btn-fullscreen';
    }
    if (!channel || !video) {
      $('mode-badge').hidden = true;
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
    setText($('now-channel'), `${channels.findIndex((c) => c.id === channel.id) + 1}. ${channel.name}`);
    setText($('now-title'), video.title);
    setText($('now-meta'), `${video.author}, ${duration(video.duration)}${channel.simulated ? '. Vídeo simulado, não é do canal cadastrado.' : ''}`);

    const airing = programAt(channel.videos, Date.now());
    const next = programAt(channel.videos, airing.end);
    setText($('now-next'), mode === 'demand'
      ? `Fora da programação. No ar agora: ${airing.video.title}`
      : late ? `${duration(Math.abs(drift))} ${drift > 0 ? 'atrás' : 'à frente'} da programação`
        : `A seguir, ${hhmm(next.start)}: ${next.video.title}`);

    toggle('btn-return', !live);
    $('btn-mute').classList.toggle('attention', !!notice && notice.type === 'muted');
    setText($('btn-play'), playback.isPlaying ? 'Pausar' : 'Reproduzir');
    setText($('btn-mute'), playback.muted ? 'Ativar som' : 'Silenciar');
    showNotice($('notice'), notice && notice.text);
  }

  playback.addEventListener('change', render);

  return {
    render,
    setChannels(list) {
      channels = list;
      listKey = '';
      $('channel-list').replaceChildren(...list.map((c, i) => el('button', {
        'data-channel': c.id, text: `${i + 1}. ${c.name}${c.simulated ? ' (simulado)' : ''}`, onclick: () => onTune(c),
      })));
      render();
    },
  };
}
