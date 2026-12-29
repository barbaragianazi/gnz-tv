// Monta a aplicação: cria os módulos e liga uns aos outros.
import { createLocalStorage } from './data/storage.js';
import { buildMixes } from './core/lineup.js';
import { createRepository, NO_SECTION } from './data/repository.js';
import { importChannel } from './data/importer.js';
import { createYouTubePlayer, STATE } from './player/youtube-player.js';
import { Playback } from './player/playback.js';
import { ImmersiveTimer } from './nav/immersive.js';
import { createFocus } from './nav/focus.js';
import { createGuide } from './ui/guide.js';
import { createSections } from './ui/sections.js';
import { createWatch } from './ui/watch.js';
import { createSearch } from './ui/search.js';
import { createManage } from './ui/manage.js';
import { createScrollRail } from './ui/scroll-rail.js';
import { createLab } from './ui/lab.js';
import { createDiagnostics } from './diagnostics.js';
import { $, setText, showNotice, hhmm, isTv, isTyping, isVisible } from './ui/dom.js';

const params = new URLSearchParams(location.search);
const html = document.documentElement;
const VIEWS = ['watch', 'search', 'manage', 'settings', 'lab'];

const storage = createLocalStorage(); // <- ponto de troca para o Supabase
let diagnostics;
const log = (type, text) => diagnostics && diagnostics.log(type, text);

let repository;
let settings;
let channels = [];
let mixes = []; // um canal por categoria, alternando os canais dela

// ---------- Player ----------
const playback = new Playback({ log });

// ---------- Modo imersivo da aplicação (não é o fullscreen do navegador) ----------
let focusBefore = null;
let touchFull = false; // tela cheia no celular: só o botão ✕ ou sair dela restauram
let scrollBefore = 0;
const immersive = new ImmersiveTimer({
  canCollapse: () => autoImmersive() && canImmerse() && playback.isPlaying && !playback.hasProblem,
  onChange(active) {
    if (active) {
      focusBefore = document.activeElement === playback.iframe ? focusOutsideFrame : document.activeElement;
      scrollBefore = $('stage').scrollTop;
    }
    html.classList.toggle('immersive', active);
    if (active) holdFocus();
    if (!active) {
      touchFull = false;
      html.classList.remove('touch-full', 'rotate');
      $('stage').scrollTop = scrollBefore;
      if (focusBefore && focusBefore.isConnected && isVisible(focusBefore)) focusBefore.focus({ preventScroll: true });
      else if (isTv()) $('btn-play').focus({ preventScroll: true });
    }
    log('imersivo', active ? 'interface recolhida' : `interface restaurada por ${immersive.lastSource}`);
  },
});
/** Com a interface recolhida na TV, mantém as teclas do controle no app. */
function holdFocus() {
  if (isTv() && immersive.active && document.activeElement !== $('key-catcher')) $('key-catcher').focus({ preventScroll: true });
}
// Canais e Ajustes só recolhem se a pessoa pediu tela cheia ali (na TV, nunca: o
// player fica escondido nessas seções).
const canImmerse = () => (document.body.dataset.view === 'watch' || (!isTv() && !!document.fullscreenElement)) && !isTyping() && !document.hidden && !(search && search.listening);
const isWide = () => html.classList.contains('wide');
// Sem escolha do usuário: ligado em TV e desktop, desligado em telas pequenas.
const autoImmersive = () => (settings.immersive === null ? isWide() : settings.immersive);

diagnostics = createDiagnostics({ playback, immersive, storage });

// ---------- Canais ----------
function tune(channel) {
  playback.tune(channel);
  if (channel) repository.saveSettings({ lastChannelId: channel.id }).catch((e) => log('erro', e.message));
}

// Seção escolhida nas abas (null = Todos). Filtra o que aparece, sem trocar o
// canal que está tocando; Canal + e Canal − passam a andar dentro dela.
let section = null;
const visibleChannels = () => (settings.byCategory ? mixes : section ? channels.filter((c) => c.section === section) : channels);

/** Escolher de novo o canal que já está no ar não recarrega o vídeo. */
function selectChannel(channel) {
  const same = playback.channel && playback.channel.id === channel.id && playback.mode === 'tv';
  if (same && playback.isPlaying && Math.abs(playback.drift) < 15) openIfPlaying();
  else tune(channel);
}

// Na TV, escolher algo no guia abre o vídeo na tela toda assim que ele começa.
// Se a pessoa continuar navegando enquanto carrega, o painel permanece aberto.
let openPending = false;
function openWhenPlaying() { openPending = isTv(); }
function openIfPlaying() {
  if (!openPending || playback.playerState !== STATE.PLAYING) return;
  if (watch.introducing) return setTimeout(openIfPlaying, 200); // o nome do canal aparece antes
  openPending = false;
  if (canImmerse() && !playback.hasProblem) setTimeout(() => immersive.collapse(), 0);
}

function stepChannel(delta) {
  const list = visibleChannels();
  if (!list.length) return;
  const index = list.findIndex((c) => playback.channel && c.id === playback.channel.id);
  if (index < 0) return tune(list[delta > 0 ? 0 : list.length - 1]);
  tune(list[(index + delta + list.length) % list.length]);
}

function showSection(name) {
  const names = [...new Set(channels.map((c) => c.section))];
  section = names.includes(name) ? name : null;
  sections.render(names, section, settings.byCategory);
  guide.setChannels(visibleChannels(), {
    withSections: !section && names.length > 1,
    empty: settings.byCategory
      ? 'Nenhuma categoria ainda. Em Canais, edite um canal e escolha a categoria dele.'
      : 'Nenhum canal. Em Canais, selecione Adicionar canal.',
  });
  watch.refresh();
  guide.setCurrent(playback.channel);
}

/** Assistir por canal ou por categoria. O que está tocando não muda. */
function browse(byCategory) {
  settings.byCategory = byCategory;
  repository.saveSettings({ byCategory }).catch((e) => log('erro', e.message));
  $('guide').scrollTop = 0;
  showSection(section);
}

async function refreshChannels() {
  channels = await repository.getChannels();
  mixes = buildMixes(channels, NO_SECTION);
  manage.setChannels(channels);
  search.setChannels(channels);
  const all = [...channels, ...mixes];
  const same = playback.channel && all.find((c) => c.id === playback.channel.id);
  if (same) playback.replaceChannel(same); // não interrompe o vídeo atual
  else tune(all.find((c) => c.id === settings.lastChannelId) || channels[0] || null);
  showSection(section);
}

/** Renova em segundo plano os canais com mais de 12 horas. */
async function refreshStale() {
  for (const id of await repository.getStaleIds()) {
    try {
      if (!(await repository.refreshChannel(id))) return; // servidor sem chave
      await refreshChannels();
    } catch (error) {
      log('erro', `atualização de canal: ${error.message}`);
      if (['quota', 'key', 'network'].includes(error.code)) return;
    }
  }
}

// ---------- Interface ----------
let guide;
let watch;
let sections;
let manage;
let search;
const focus = createFocus({ defaultElement: () => (document.body.dataset.view === 'watch' ? $('btn-play') : document.querySelector('.tabs [aria-current="page"]')) });

function setView(view, { push = true } = {}) {
  if (!VIEWS.includes(view)) view = 'watch';
  const previous = document.body.dataset.view;
  if (view !== previous && push) {
    // Uma única entrada no histórico: Voltar sempre retorna a Assistir.
    if (view === 'watch') { history.back(); return; }
    if (previous === 'watch') history.pushState({ view }, '');
    else history.replaceState({ view }, '');
  }
  document.body.dataset.view = view;
  for (const tab of document.querySelectorAll('[data-goto]')) {
    if (tab.dataset.goto === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (view !== previous) $('stage').scrollTop = 0;
  if (view !== 'search' && search) search.cancel();
  syncPlayerVisibility();
  // Quem estava em um resultado da busca, que sumiu, segue nos controles.
  const active = document.activeElement;
  if (view === 'watch' && previous === 'search' && isTv() && (active === document.body || !isVisible(active))) $('btn-play').focus({ preventScroll: true });
}

/** Logo: Assistir como ao abrir o app, no topo e com todos os canais. O vídeo segue. */
function goHome() {
  $('stage').scrollTop = 0;
  $('guide').scrollTop = 0;
  showSection(null);
  setView('watch');
}

/** Silencia o vídeo enquanto o microfone ouve, e só devolve o som que tirou. */
let mutedForVoice = false;
function hushForVoice(listening) {
  if (listening && playback.isPlaying && !playback.muted) {
    playback.toggleMute();
    mutedForVoice = true;
  } else if (!listening && mutedForVoice) {
    mutedForVoice = false;
    if (playback.muted) playback.toggleMute();
  }
}

function syncPlayerVisibility() {
  if (isVisible($('player-frame'))) playback.resume();
  else playback.suspend();
}

const isTouch = () => !isTv() && matchMedia('(pointer: coarse)').matches;

/**
 * Esconde a barra do navegador da TV. Nenhum navegador permite isso sem uma
 * ação do usuário, então acontece na primeira tecla ou clique. Uma vez só:
 * se o usuário sair da tela cheia, a escolha dele é respeitada.
 */
let autoFullscreenDone = false;
function autoFullscreen() {
  if (autoFullscreenDone || !isTv() || !settings || !settings.tvFullscreen || isTyping()) return;
  autoFullscreenDone = true;
  if (document.fullscreenElement || !html.requestFullscreen) return;
  html.requestFullscreen().catch((error) => log('erro', `tela cheia automática: ${error.message}`));
}

function toggleFullscreen() {
  autoFullscreenDone = true;
  // Na TV a barra já pode estar escondida: o botão só recolhe a interface.
  if (isTv() && document.fullscreenElement) {
    setTimeout(() => immersive.collapse(), 0);
    return;
  }
  if (document.fullscreenElement) {
    document.exitFullscreen().catch((error) => log('erro', `tela cheia: ${error.message}`));
    return;
  }
  // "Tela cheia" é o vídeo na tela toda: recolhe a interface também, mesmo que
  // o navegador recuse a tela cheia nativa (caso do iPhone, por exemplo).
  const touch = isTouch();
  setTimeout(() => {
    immersive.collapse();
    if (!touch) return;
    touchFull = true;
    html.classList.add('touch-full');
  }, touch ? 0 : 500);
  const request = html.requestFullscreen ? html.requestFullscreen() : Promise.reject(new Error('não suportada'));
  request.catch((error) => {
    log('erro', `tela cheia: ${error.message}`);
    if (touch) html.classList.add('rotate');
    else showNotice($('notice'), 'Este navegador não permite esconder as próprias barras.');
  });
}

function exitTouchFull() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  immersive.activity('saída da tela cheia');
}

/** Deita a tela no celular. Vale também para o botão do próprio player. */
async function onFullscreenChange() {
  const element = document.fullscreenElement;
  setText($('btn-fullscreen').querySelector('.tip'), element && !isTv() ? 'Sair da tela cheia' : 'Tela cheia');
  if (!element) return immersive.activity('saída da tela cheia');
  if (!isTouch()) return;
  try {
    await screen.orientation.lock('landscape');
  } catch (error) {
    log('tela', `orientação não travada: ${error.message}`);
    if (element === html) html.classList.add('rotate');
  }
}

function bindSettings() {
  const show = () => {
    $('set-tv').setAttribute('aria-checked', String(isTv()));
    $('set-fullscreen').hidden = !isTv();
    $('set-fullscreen').setAttribute('aria-checked', String(settings.tvFullscreen));
    $('set-immersive').setAttribute('aria-checked', String(autoImmersive()));
    $('set-wheel').setAttribute('aria-checked', String(settings.wheelHorizontal));
    $('set-motion').setAttribute('aria-checked', String(settings.motion));
    html.classList.toggle('still', !settings.motion);
    $('set-debug').setAttribute('aria-checked', String(diagnostics.enabled));
    $('tab-lab').hidden = !diagnostics.enabled;
  };
  const save = async (patch) => {
    settings = { ...settings, ...patch };
    show();
    try {
      await repository.saveSettings(patch);
    } catch (error) {
      showNotice($('settings-message'), `Não foi possível salvar: ${error.message}`);
    }
  };
  // Vale só para este aparelho, por isso não passa pelo repository (que um dia
  // será sincronizado). boot.js lê o valor ao recarregar.
  $('set-tv').addEventListener('click', () => {
    try {
      localStorage.setItem('gnztv:interface', isTv() ? 'web' : 'tv');
    } catch (error) {
      return showNotice($('settings-message'), 'Este navegador não permite salvar a escolha.');
    }
    const url = new URL(location.href);
    url.searchParams.delete('modo');
    location.replace(url);
  });
  $('set-fullscreen').addEventListener('click', () => {
    save({ tvFullscreen: !settings.tvFullscreen });
    autoFullscreenDone = !settings.tvFullscreen;
    if (settings.tvFullscreen) autoFullscreen();
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  });
  $('set-immersive').addEventListener('click', () => save({ immersive: !autoImmersive() }));
  $('set-wheel').addEventListener('click', () => save({ wheelHorizontal: !settings.wheelHorizontal }));
  $('set-motion').addEventListener('click', () => save({ motion: !settings.motion }));
  $('set-debug').addEventListener('click', () => { diagnostics.setEnabled(!diagnostics.enabled); show(); });
  $('btn-restore').addEventListener('click', async () => {
    try {
      await repository.restoreDemos();
      await refreshChannels();
      showNotice($('settings-message'), 'Canais de demonstração restaurados.', true);
    } catch (error) {
      showNotice($('settings-message'), `Não foi possível restaurar: ${error.message}`);
    }
  });
  addEventListener('resize', show);
  show();
}

// ---------- Entrada: teclado e controle remoto ----------
const BACK_CODES = [461, 27]; // 461 = Voltar da LG; 27 = Esc
const MODIFIERS = ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'];
const MEDIA = {
  415: () => { if (!playback.isPlaying) playback.togglePlay(); },
  19: () => { if (playback.isPlaying) playback.togglePlay(); },
  413: () => { if (playback.isPlaying) playback.togglePlay(); },
  179: () => playback.togglePlay(),
  417: () => playback.step(1),
  412: () => playback.step(-1),
  // Canal + e Canal −: o código varia conforme a TV e o navegador.
  33: () => stepChannel(1), 427: () => stepChannel(1), 166: () => stepChannel(1),
  34: () => stepChannel(-1), 428: () => stepChannel(-1), 167: () => stepChannel(-1),
};
const MEDIA_NAMES = { ChannelUp: 33, ChannelDown: 34, PageUp: 33, PageDown: 34 };
const mediaAction = (event) => MEDIA[MEDIA_NAMES[event.key] || event.keyCode];

let lastPop = 0;
function goBack() {
  if (search.cancel() || manage.closeForm()) return;
  if (document.body.dataset.view === 'watch') return;
  // O navegador da LG pode também voltar sozinho. Espera para não voltar duas vezes.
  const pressed = Date.now();
  setTimeout(() => { if (lastPop < pressed && document.body.dataset.view !== 'watch') history.back(); }, 120);
}

/** Canal + e Canal − em tela cheia: mostra o nome do canal e volta ao vídeo. */
function runMedia(action, reopen) {
  const before = playback.channel;
  action();
  if (reopen && playback.channel !== before) openWhenPlaying();
}

const keysDown = new Set();
addEventListener('keydown', (event) => {
  if (MODIFIERS.includes(event.key)) return;
  keysDown.add(event.keyCode);
  const wasOpening = openPending;
  openPending = false; // um OK no guia volta a ligar, no clique que vem depois
  if (!BACK_CODES.includes(event.keyCode)) autoFullscreen();
  const wasCollapsed = immersive.activity('teclado');
  const code = event.keyCode;
  const inWatch = document.body.dataset.view === 'watch';
  const media = mediaAction(event);
  if (inWatch && media && !isTyping()) { event.preventDefault(); return runMedia(media, wasCollapsed || wasOpening); }
  // Interface recolhida: a primeira tecla apenas a traz de volta.
  if (wasCollapsed) { event.preventDefault(); return event.stopPropagation(); }
  if (BACK_CODES.includes(code)) {
    if (code === 461) event.preventDefault();
    return goBack();
  }
  if (focus.handleKey(event)) return;
  if (inWatch && !isTyping() && !event.ctrlKey && !event.altKey && !event.metaKey && /^[1-9]$/.test(event.key)) {
    const channel = visibleChannels()[event.key - 1];
    if (channel) tune(channel);
  }
}, true);

// Alguns navegadores de TV entregam só o keyup. Se a tecla foi "solta" sem ter
// sido "apertada", ela ainda vale para trazer a interface de volta.
addEventListener('keyup', (event) => {
  if (keysDown.delete(event.keyCode) || MODIFIERS.includes(event.key)) return;
  const media = mediaAction(event);
  const reopen = openPending || immersive.active;
  if (immersive.active) immersive.activity('tecla solta');
  if (media && document.body.dataset.view === 'watch' && !isTyping()) runMedia(media, reopen);
}, true);

addEventListener('popstate', (event) => {
  lastPop = Date.now();
  setView((event.state && event.state.view) || 'watch', { push: false });
});

// ---------- Entrada: ponteiro, roda e toque ----------
/** Interação com ponteiro. No celular em tela cheia, tocar não traz a interface. */
const interact = (source) => { if (!touchFull) immersive.activity(source); };
let lastX = null;
let lastY = null;
function onPointerMove(event) {
  // Quando o layout muda, o navegador gera "movimentos" sem o ponteiro ter
  // saído do lugar. Só conta se a posição na tela mudou.
  if (event.screenX === lastX && event.screenY === lastY) return;
  const first = lastX === null;
  lastX = event.screenX;
  lastY = event.screenY;
  if (first && immersive.active) return;
  if (event.pointerType !== 'touch') focus.handlePointer(event.target);
  interact('ponteiro');
  if (document.activeElement === playback.iframe && event.target !== playback.iframe) returnFocus();
}
addEventListener('mousemove', onPointerMove, { passive: true });
addEventListener('mouseover', onPointerMove, { passive: true });
addEventListener('wheel', () => interact('roda'), { passive: true });
addEventListener('pointerdown', () => interact('clique'), { passive: true });
addEventListener('click', () => { interact('clique'); autoFullscreen(); });
// Evento próprio do webOS: cursor reapareceu, mesmo que sobre o vídeo.
document.addEventListener('cursorStateChange', (event) => {
  if (event.detail && event.detail.visibility) interact('cursor da LG');
});

// Cliques dentro do iframe não chegam aqui, e ele passa a receber as teclas.
// Na TV isso "mataria" o controle: o foco é devolvido à aplicação.
let focusOutsideFrame = null;
addEventListener('focusin', (event) => { if (event.target !== playback.iframe) focusOutsideFrame = event.target; });
function returnFocus() {
  if (document.activeElement !== playback.iframe) return;
  window.focus();
  playback.iframe.blur();
  if (focusOutsideFrame && focusOutsideFrame.isConnected) focusOutsideFrame.focus({ preventScroll: true });
}
addEventListener('blur', () => setTimeout(() => {
  if (!playback.iframe || document.activeElement !== playback.iframe) return;
  log('foco', 'o iframe do YouTube recebeu o foco');
  interact('clique no player');
  if (isTv()) setTimeout(returnFocus, 800);
}, 0));

// ---------- Início ----------
async function start() {
  const response = await fetch('data/demo-channels.json');
  if (!response.ok) throw new Error(`demo-channels.json: HTTP ${response.status}`);
  repository = createRepository({ storage, importChannel, demoChannels: (await response.json()).channels });
  settings = await repository.getSettings();

  guide = createGuide({
    onTune: (channel) => { openWhenPlaying(); selectChannel(channel); },
    onPick: (channel, index) => { openWhenPlaying(); playback.playOnDemand(channel, index); },
    wheelEnabled: () => settings.wheelHorizontal,
  });
  watch = createWatch({
    playback,
    onChannelStep: stepChannel,
    onFullscreen: toggleFullscreen,
  });
  sections = createSections({ onSelect: showSection, onBrowse: browse });
  manage = createManage({ repository, onChanged: refreshChannels });
  search = createSearch({
    onTune: (channel) => { openWhenPlaying(); selectChannel(channel); setView('watch'); },
    onPick: (channel, index) => { openWhenPlaying(); playback.playOnDemand(channel, index); setView('watch'); },
    onListening: hushForVoice,
    log,
  });
  createLab();
  createScrollRail();
  playback.addEventListener('change', () => { guide.setCurrent(playback.channel); openIfPlaying(); });

  diagnostics.setEnabled(params.get('debug') === 'true');
  bindSettings();
  for (const tab of document.querySelectorAll('[data-goto]')) {
    tab.addEventListener('click', () => {
      setView(tab.dataset.goto);
      if (tab.dataset.goto === 'search') search.open();
    });
  }
  $('btn-home').addEventListener('click', goHome);
  addEventListener('resize', syncPlayerVisibility);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  $('btn-exit').addEventListener('click', exitTouchFull);

  history.replaceState({ view: 'watch' }, '');
  setView('watch', { push: false });
  await refreshChannels();
  if (isTv()) $('btn-play').focus();

  const tick = () => {
    setText($('clock'), hhmm(Date.now()));
    if (playback.player) playback.syncMuted(playback.player.isMuted());
    watch.render();
    guide.update();
    holdFocus();
  };
  tick();
  setInterval(tick, 1000);
  immersive.arm();
  refreshStale();
  setInterval(refreshStale, 3600000);

  const player = await createYouTubePlayer('yt-player', {
    onState: (state) => playback.handleState(state),
    onError: (code) => playback.handleError(code),
    onAutoplayBlocked: () => playback.handleAutoplayBlocked(),
  });
  playback.iframe = player.getIframe();
  playback.attach(player);
}

start().catch((error) => {
  log('erro', error.message);
  playback.notice = { type: 'error', text: `${error.message} Verifique a conexão e recarregue a página.` };
  playback.emit();
  showNotice($('notice'), playback.notice.text);
});
