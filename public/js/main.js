// Monta a aplicação: cria os módulos e liga uns aos outros.
import { createLocalStorage } from './data/storage.js';
import { createRepository } from './data/repository.js';
import { importChannel } from './data/importer.js';
import { createYouTubePlayer } from './player/youtube-player.js';
import { Playback } from './player/playback.js';
import { ImmersiveTimer } from './nav/immersive.js';
import { createFocus } from './nav/focus.js';
import { mapWheelToHorizontal } from './nav/wheel.js';
import { createGuide } from './ui/guide.js';
import { createWatch } from './ui/watch.js';
import { createManage } from './ui/manage.js';
import { createLab } from './ui/lab.js';
import { createDiagnostics } from './diagnostics.js';
import { $, setText, showNotice, hhmm, isTv, isTyping, isVisible } from './ui/dom.js';

const params = new URLSearchParams(location.search);
const html = document.documentElement;
const VIEWS = ['watch', 'manage', 'settings', 'lab'];

const storage = createLocalStorage(); // <- ponto de troca para o Supabase
let diagnostics;
const log = (type, text) => diagnostics && diagnostics.log(type, text);

let repository;
let settings;
let channels = [];

// ---------- Player ----------
const playback = new Playback({ log });

// ---------- Modo imersivo da aplicação (não é o fullscreen do navegador) ----------
let focusBefore = null;
let touchFull = false; // tela cheia no celular: só o botão ✕ ou sair dela restauram
let scrollBefore = 0;
const immersive = new ImmersiveTimer({
  canCollapse: () => autoImmersive() && canImmerse() && playback.isPlaying && !playback.notice,
  onChange(active) {
    if (active) {
      focusBefore = document.activeElement;
      scrollBefore = $('stage').scrollTop;
    }
    html.classList.toggle('immersive', active);
    if (!active) {
      touchFull = false;
      html.classList.remove('touch-full', 'rotate');
      $('stage').scrollTop = scrollBefore;
      if (focusBefore && focusBefore.isConnected && isVisible(focusBefore)) focusBefore.focus({ preventScroll: true });
    }
    log('imersivo', active ? 'interface recolhida' : `interface restaurada por ${immersive.lastSource}`);
  },
});
const canImmerse = () => document.body.dataset.view === 'watch' && !isTyping() && !document.hidden;
const isWide = () => isTv() || innerWidth >= 1024;
// Sem escolha do usuário: ligado em TV e desktop, desligado em telas pequenas.
const autoImmersive = () => (settings.immersive === null ? isWide() : settings.immersive);

diagnostics = createDiagnostics({ playback, immersive, storage });

// ---------- Canais ----------
function tune(channel) {
  playback.tune(channel);
  if (channel) repository.saveSettings({ lastChannelId: channel.id }).catch((e) => log('erro', e.message));
}

function stepChannel(delta) {
  if (!channels.length) return;
  const index = channels.findIndex((c) => playback.channel && c.id === playback.channel.id);
  tune(channels[(index + delta + channels.length) % channels.length]);
}

async function refreshChannels() {
  channels = await repository.getChannels();
  guide.setChannels(channels);
  manage.setChannels(channels);
  const same = playback.channel && channels.find((c) => c.id === playback.channel.id);
  if (same) playback.replaceChannel(same); // não interrompe o vídeo atual
  else tune(channels.find((c) => c.id === settings.lastChannelId) || channels[0] || null);
  watch.setChannels(channels);
  guide.setCurrent(playback.channel);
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
let manage;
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
  syncPlayerVisibility();
}

function syncPlayerVisibility() {
  if (isVisible($('player-frame'))) playback.resume();
  else playback.suspend();
}

const isTouch = () => !isTv() && matchMedia('(pointer: coarse)').matches;

function toggleFullscreen() {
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
  setText($('btn-fullscreen'), element ? 'Sair da tela cheia' : 'Tela cheia');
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
    $('set-immersive').setAttribute('aria-checked', String(autoImmersive()));
    $('set-wheel').setAttribute('aria-checked', String(settings.wheelHorizontal));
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
  $('set-immersive').addEventListener('click', () => save({ immersive: !autoImmersive() }));
  $('set-wheel').addEventListener('click', () => save({ wheelHorizontal: !settings.wheelHorizontal }));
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
  33: () => stepChannel(1),  // PageUp: usada como Canal + em alguns controles
  34: () => stepChannel(-1),
};

let lastPop = 0;
function goBack() {
  if (manage.closeForm()) return;
  if (document.body.dataset.view === 'watch') return;
  // O navegador da LG pode também voltar sozinho. Espera para não voltar duas vezes.
  const pressed = Date.now();
  setTimeout(() => { if (lastPop < pressed && document.body.dataset.view !== 'watch') history.back(); }, 120);
}

addEventListener('keydown', (event) => {
  if (MODIFIERS.includes(event.key)) return;
  const wasCollapsed = immersive.activity('teclado');
  const code = event.keyCode;
  const inWatch = document.body.dataset.view === 'watch';
  if (inWatch && MEDIA[code] && !isTyping()) { event.preventDefault(); return MEDIA[code](); }
  // Interface recolhida: a primeira tecla apenas a traz de volta.
  if (wasCollapsed) { event.preventDefault(); return event.stopPropagation(); }
  if (BACK_CODES.includes(code)) {
    if (code === 461) event.preventDefault();
    return goBack();
  }
  if (focus.handleKey(event)) return;
  if (inWatch && !isTyping() && !event.ctrlKey && !event.altKey && !event.metaKey && /^[1-9]$/.test(event.key)) {
    const channel = channels[event.key - 1];
    if (channel) tune(channel);
  }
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
addEventListener('click', () => interact('clique'));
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

  guide = createGuide({ onTune: tune, onPick: (channel, index) => playback.playOnDemand(channel, index) });
  watch = createWatch({
    playback,
    onTune: tune,
    onChannelStep: stepChannel,
    onFullscreen: toggleFullscreen,
  });
  manage = createManage({ repository, onChanged: refreshChannels });
  createLab();
  mapWheelToHorizontal(guide.element, {
    enabled: () => settings.wheelHorizontal,
    except: '.guide-channel, .guide-corner', // sobre os nomes, a roda rola na vertical
  });
  playback.addEventListener('change', () => guide.setCurrent(playback.channel));

  diagnostics.setEnabled(params.get('debug') === 'true');
  bindSettings();
  for (const tab of document.querySelectorAll('[data-goto]')) tab.addEventListener('click', () => setView(tab.dataset.goto));
  addEventListener('resize', syncPlayerVisibility);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  $('btn-exit').addEventListener('click', exitTouchFull);

  history.replaceState({ view: 'watch' }, '');
  setView('watch', { push: false });
  await refreshChannels();
  if (isTv()) $('btn-play').focus();

  const tick = () => {
    setText($('clock'), hhmm(Date.now()));
    if (playback.player) playback.muted = !!playback.player.isMuted();
    watch.render();
    guide.update();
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
