// Painel de diagnóstico. Tudo fica nesta página: nada é enviado para fora.
import { STATE_NAMES } from './player/youtube-player.js';
import { $, el, isTyping } from './ui/dom.js';

const MAX_LOG = 80;
const HIGH_FREQUENCY = new Set(['mousemove', 'pointermove', 'mouseover', 'scroll', 'wheel', 'mousewheel']);
const EVENTS = ['keydown', 'keyup', 'mousemove', 'pointermove', 'mouseover', 'pointerdown', 'click', 'wheel', 'mousewheel', 'scroll', 'touchstart', 'cursorStateChange'];

const describeNode = (node) => {
  if (!node || !node.tagName) return node === document ? 'document' : '-';
  const name = node.id ? `#${node.id}` : node.className && typeof node.className === 'string' ? `.${node.className.split(' ')[0]}` : '';
  const text = node.matches('button') ? ` "${node.textContent.trim().slice(0, 24)}"` : '';
  return node.tagName.toLowerCase() + name + text;
};

function describeEvent(e) {
  if (e.type.startsWith('key')) {
    // Não registra o que é digitado nos campos.
    if (isTyping() && e.key && e.key.length === 1) return '(caractere digitado)';
    return `key=${e.key} code=${e.code || '-'} keyCode=${e.keyCode}${e.repeat ? ' repetida' : ''}`;
  }
  if (e.type === 'wheel') return `deltaX=${e.deltaX.toFixed(1)} deltaY=${e.deltaY.toFixed(1)} mode=${e.deltaMode} em ${describeNode(e.target)}`;
  if (e.type === 'mousewheel') return `wheelDelta=${e.wheelDelta} em ${describeNode(e.target)}`;
  if (e.type === 'scroll') {
    const t = e.target === document ? document.documentElement : e.target;
    return `${describeNode(t)} x=${Math.round(t.scrollLeft)} y=${Math.round(t.scrollTop)}`;
  }
  if (e.type === 'cursorStateChange') return `visibility=${e.detail && e.detail.visibility}`;
  if ('clientX' in e) return `${Math.round(e.clientX)},${Math.round(e.clientY)} em ${describeNode(e.target)}`;
  return describeNode(e.target);
}

export function createDiagnostics({ playback, immersive, storage }) {
  const root = $('debug');
  const entries = [];
  const counts = Object.fromEntries(EVENTS.map((name) => [name, 0]));
  const lastLogged = {};
  const fields = {};
  let lastWheel = 'nenhum evento recebido';
  let lastError = 'nenhum';
  let frozen = false;
  let enabled = false;
  let timer;
  let dirty = false;

  function log(type, text) {
    if (type === 'erro') lastError = text;
    entries.unshift({ time: new Date().toLocaleTimeString('pt-BR'), type, text });
    entries.length = Math.min(entries.length, MAX_LOG);
    dirty = true;
  }

  for (const name of EVENTS) {
    addEventListener(name, (e) => {
      counts[name]++;
      if (name === 'wheel') lastWheel = describeEvent(e);
      if (!enabled || (e.target instanceof Node && root.contains(e.target) && name === 'scroll')) return;
      const now = Date.now();
      if (HIGH_FREQUENCY.has(name) && now - (lastLogged[name] || 0) < 400) return;
      lastLogged[name] = now;
      log(name, describeEvent(e));
    }, { capture: true, passive: true });
  }
  addEventListener('error', (e) => log('erro', e.message || `falha ao carregar ${describeNode(e.target)}`), true);
  addEventListener('unhandledrejection', (e) => log('erro', String((e.reason && e.reason.message) || e.reason)));
  document.addEventListener('securitypolicyviolation', (e) => log('erro', `CSP bloqueou ${e.blockedURI} (${e.violatedDirective})`));
  document.addEventListener('visibilitychange', () => log('página', document.visibilityState));

  const has = (value) => (value ? 'sim' : 'não');
  const chrome = /Chrome\/([\d.]+)/.exec(navigator.userAgent);
  const media = (query) => matchMedia(query).matches;

  const values = {
    'User Agent': () => navigator.userAgent,
    'Motor': () => (chrome ? `Chromium ${chrome[1]}` : 'Chromium não identificado'),
    'Viewport': () => `${innerWidth} x ${innerHeight}, DPR ${devicePixelRatio}`,
    'Tela': () => `${screen.width} x ${screen.height}`,
    'Interface': () => `${document.documentElement.dataset.ui}, seção ${document.body.dataset.view}`,
    'Entrada': () => `hover ${has(media('(hover: hover)'))}, ponteiro ${media('(pointer: fine)') ? 'fino' : media('(pointer: coarse)') ? 'grosso' : 'nenhum'}, toque ${navigator.maxTouchPoints}`,
    'Recursos': () => `fullscreen ${has(document.fullscreenEnabled)}, HTTPS ${has(isSecureContext)}, LocalStorage ${has(storage.persistent)}, online ${has(navigator.onLine)}`,
    'Idioma': () => navigator.language,
    'Relógio': () => new Date().toLocaleString('pt-BR', { timeZoneName: 'short' }),
    'Player': () => (playback.player ? STATE_NAMES[playback.playerState] : 'API não carregada'),
    'Vídeo': () => (playback.video ? `${playback.video.id}, ${playback.player ? Math.round(playback.player.getTime()) : 0}s, modo ${playback.mode}, desvio ${playback.drift.toFixed(1)}s` : '-'),
    'Último erro': () => lastError,
    'Inatividade': () => immersive.describe(),
    'Tela cheia nativa': () => has(document.fullscreenElement),
    'Foco': () => describeNode(document.activeElement),
    'Última roda': () => lastWheel,
    'Contagem': () => EVENTS.map((name) => `${name} ${counts[name]}`).join(', '),
  };

  const list = el('ol');
  const freeze = el('button', { text: 'Congelar', onclick: () => { frozen = !frozen; freeze.textContent = frozen ? 'Continuar' : 'Congelar'; } });
  const copy = el('button', { text: 'Copiar', onclick: copyReport });

  function report() {
    return [...Object.entries(values).map(([k, get]) => `${k}: ${get()}`), '', ...entries.map((e) => `${e.time} [${e.type}] ${e.text}`)].join('\n');
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report());
      copy.textContent = 'Copiado';
    } catch {
      copy.textContent = 'Cópia indisponível';
    }
    setTimeout(() => { copy.textContent = 'Copiar'; }, 2000);
  }

  const dl = el('dl');
  for (const name of Object.keys(values)) {
    fields[name] = el('dd');
    dl.append(el('dt', { text: name }), fields[name]);
  }
  root.append(el('div', { class: 'row' }, freeze, copy, el('button', {
    text: 'Limpar', onclick: () => { entries.length = 0; for (const k of EVENTS) counts[k] = 0; lastWheel = 'nenhum evento recebido'; lastError = 'nenhum'; dirty = true; },
  })), dl, list);

  function render() {
    if (frozen) return;
    for (const [name, get] of Object.entries(values)) {
      const text = String(get());
      if (fields[name].textContent !== text) fields[name].textContent = text;
    }
    if (!dirty) return;
    dirty = false;
    list.replaceChildren(...entries.map((e) => el('li', { class: e.type === 'erro' ? 'erro' : '', text: `${e.time} [${e.type}] ${e.text}` })));
  }

  return {
    log,
    get enabled() { return enabled; },
    setEnabled(value) {
      enabled = value;
      root.hidden = !value;
      document.documentElement.classList.toggle('debugging', value);
      clearInterval(timer);
      if (value) { render(); timer = setInterval(render, 250); }
    },
  };
}
