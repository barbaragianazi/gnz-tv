// Seção Buscar: texto digitado ou falado, nos canais cadastrados e nos vídeos.
import { search } from '../core/search.js';
import { programAt } from '../core/schedule.js';
import { isNew } from '../core/lineup.js';
import { NO_SECTION } from '../data/repository.js';
import { createVoice } from './voice.js';
import { $, avatar, cover, duration, el, isTv, setText, showNotice } from './dom.js';

const DELAY = 150; // espera a digitação parar um instante

export function createSearch({ onTune, onPick, onListening, log }) {
  const input = $('input-search');
  const mic = $('btn-mic');
  const results = $('search-results');
  let channels = [];
  let timer = 0;

  const voice = createVoice({
    onText(text) { input.value = text; render(); },
    onChange(listening) {
      mic.setAttribute('aria-pressed', String(listening));
      setText(mic.querySelector('.tip'), listening ? 'Parar de ouvir' : 'Buscar por voz');
      input.placeholder = listening ? 'Ouvindo, pode falar…' : 'Canal, vídeo ou assunto';
      onListening(listening);
    },
    onError(text, code) {
      showNotice($('search-message'), text);
      if (code) log('erro', `microfone: ${code}`);
    },
  });
  mic.hidden = isTv() || !voice.supported;
  setText($('search-hint'), isTv()
    ? 'Selecione o campo e fale com o botão de microfone do controle ou do teclado da TV.'
    : voice.supported ? '' : 'Este navegador não tem busca por voz. No celular, use o microfone do teclado.');

  function channelResult(channel) {
    const program = programAt(channel.videos, Date.now(), channel.anchor);
    return el('button', { class: 'result-channel', 'data-key': channel.id, onclick: () => onTune(channel) },
      avatar(channel), el('span', {}, el('strong', { text: channel.name }),
        el('small', { text: program && !channel.simulated ? `No ar: ${program.video.title}` : channel.section })));
  }

  function videoResult({ channel, index, video }) {
    const author = channel.kind === 'demo' ? video.author : channel.name;
    return el('button', { class: 'result', 'data-key': `${channel.id}@${video.id}`, onclick: () => onPick(channel, index) },
      el('span', { class: 'cover' }, cover(video.id), isNew(video) ? el('b', { class: 'new', text: 'Novo' }) : ''),
      el('span', { class: 'result-text' }, el('span', { class: 'program-title', text: video.title }),
        el('small', { text: `${duration(video.duration)}, ${author}` })));
  }

  /** Sem nada escrito: categorias prontas, para buscar sem digitar. */
  function suggestions() {
    const names = [...new Set(channels.map((c) => c.section))].filter((name) => name !== NO_SECTION);
    if (!names.length) return [];
    return [el('h3', { text: 'Categorias' }), el('div', { class: 'chips' }, ...names.map((name) => el('button', {
      text: name, 'data-key': name, onclick: () => { input.value = name; render(); focusFirst(); },
    })))];
  }

  function render() {
    clearTimeout(timer);
    const query = input.value.trim();
    const active = results.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const found = search(channels, query);
    const total = found.channels.length + found.videos.length;
    showNotice($('search-message'), null);
    $('btn-clear').hidden = !input.value;
    setText($('search-status'), !query ? '' : !total
      ? `Nada encontrado para "${query}". A busca procura nos canais que você cadastrou.`
      : total === 1 ? '1 resultado' : `${total} resultados`);
    results.replaceChildren(...(query ? [
      ...(found.channels.length ? [el('h3', { text: 'Canais' }), el('div', { class: 'result-grid' }, ...found.channels.map(channelResult))] : []),
      ...(found.videos.length ? [el('h3', { text: 'Vídeos' }), el('div', { class: 'result-grid' }, ...found.videos.map(videoResult))] : []),
    ] : suggestions()));
    // Os canais se renovam sozinhos: quem estava em um resultado continua nele.
    if (active) {
      const target = [...results.querySelectorAll('button')].find((node) => node.dataset.key === active);
      if (target) target.focus({ preventScroll: true });
    }
  }

  function focusFirst() {
    const first = results.querySelector('button');
    if (first) first.focus();
    else input.blur(); // fecha o teclado e deixa o aviso à vista
  }

  input.addEventListener('input', (event) => {
    voice.cancel(); // digitar vale mais do que a fala em andamento
    // Só o tipo e o tamanho, nunca o texto: mostra se o ditado da TV chegou aqui.
    log('busca', `campo alterado: ${event.inputType || 'sem tipo'}, ${input.value.length} caracteres`);
    clearTimeout(timer);
    timer = setTimeout(render, DELAY);
  });
  // Alguns teclados de TV só avisam ao terminar.
  input.addEventListener('change', render);
  $('search-form').addEventListener('submit', (event) => {
    event.preventDefault();
    voice.cancel();
    render();
    if (input.value.trim()) focusFirst();
  });
  $('btn-clear').addEventListener('click', () => { voice.cancel(); input.value = ''; render(); input.focus(); });
  mic.addEventListener('click', () => {
    if (voice.cancel()) return;
    showNotice($('search-message'), null);
    input.blur(); // no celular, o teclado cobriria os resultados
    voice.start();
  });

  return {
    setChannels(list) { channels = list; render(); },
    /** Abriu a seção. No celular o teclado não abre sozinho: cobriria o microfone. */
    open() {
      showNotice($('search-message'), null);
      if (isTv() || matchMedia('(hover: hover)').matches) input.focus();
    },
    cancel: voice.cancel,
    get listening() { return voice.listening; },
  };
}
