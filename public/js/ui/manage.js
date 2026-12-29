// Cadastro, edição e exclusão de canais.
import { parseChannelUrl } from '../core/youtube-url.js';
import { NO_SECTION } from '../data/repository.js';
import { $, avatar, channelCover, el, hhmm, iconButton, setText, showNotice } from './dom.js';

const SUGGESTED = ['Notícias', 'Tecnologia', 'Psicologia', 'Culinária', 'Música', 'Filmes', 'Ciência', 'Esportes', 'Humor'];
const NO_KEY = 'O canal está salvo, mas o servidor ainda não tem a chave do YouTube. Enquanto isso, ele toca vídeos de demonstração.';

export function createManage({ repository, onChanged }) {
  const form = $('channel-form');
  const urlInput = $('input-url');
  const nameInput = $('input-name');
  const feedback = $('url-feedback');
  const sectionInput = $('input-section');
  let section = '';      // escolhida no formulário
  let editing = null;
  let confirming = null;
  let channels = [];
  let filter = null;     // categoria mostrada na lista (null = Todos)
  let opener = null;
  let saving = false;
  const refreshing = new Set();
  let messageTimer = 0;

  /** Confirmações somem sozinhas; avisos e erros ficam até a próxima ação. */
  function say(text, success = false) {
    clearTimeout(messageTimer);
    showNotice($('manage-message'), text, success);
    if (text && success) messageTimer = setTimeout(() => showNotice($('manage-message'), null), 6000);
  }

  function setFeedback(text, isError = false) {
    setText(feedback, text);
    feedback.classList.toggle('error', isError);
    urlInput.setAttribute('aria-invalid', String(isError));
  }

  /** Botões em vez de lista suspensa: funcionam igual com controle, toque e mouse. */
  function renderSections() {
    const used = channels.map((c) => c.section).filter((s) => s !== NO_SECTION);
    const names = [...new Set([...used, ...SUGGESTED])];
    const custom = !sectionInput.hidden;
    const choose = (value, other) => {
      section = value;
      sectionInput.hidden = !other;
      renderSections();
      const pressed = $('section-options').querySelector('[aria-pressed="true"]');
      if (other) sectionInput.focus();
      else if (pressed) pressed.focus();
    };
    $('section-options').replaceChildren(
      el('button', { text: 'Nenhuma', 'aria-pressed': String(!custom && !section), onclick: () => choose('', false) }),
      ...names.map((name) => el('button', { text: name, 'aria-pressed': String(!custom && section === name), onclick: () => choose(name, false) })),
      el('button', { text: 'Criar outra', 'aria-pressed': String(custom), onclick: () => choose('', true) }),
    );
  }

  function openForm(channel = null) {
    editing = channel;
    confirming = null;
    opener = document.activeElement && document.activeElement.dataset.key ? document.activeElement.dataset.key : null;
    render();
    form.hidden = false;
    setText($('form-title'), channel ? `Editar ${channel.name}` : 'Adicionar canal');
    $('field-url').hidden = !!channel && channel.kind === 'demo';
    urlInput.value = channel ? channel.url || '' : '';
    nameInput.value = channel ? channel.name : '';
    section = channel && channel.section !== NO_SECTION ? channel.section : '';
    sectionInput.value = '';
    sectionInput.hidden = true;
    renderSections();
    setFeedback('');
    say(null);
    const first = $('field-url').hidden ? nameInput : urlInput;
    first.focus();
    form.scrollIntoView({ block: 'nearest' });
  }

  function closeForm() {
    if (form.hidden) return false;
    form.hidden = true;
    const back = opener && document.querySelector(`#manage-list [data-key="${CSS.escape(opener)}"]`);
    (back || $('btn-add')).focus();
    return true;
  }

  urlInput.addEventListener('input', () => {
    if (!urlInput.value.trim()) return setFeedback('');
    const parsed = parseChannelUrl(urlInput.value);
    // Enquanto digita, só confirma; erros aparecem ao sair do campo ou salvar.
    setFeedback(parsed.ok ? `Formato válido: ${parsed.value}` : '');
  });
  urlInput.addEventListener('change', () => {
    const parsed = parseChannelUrl(urlInput.value);
    if (urlInput.value.trim() && !parsed.ok) setFeedback(parsed.error, true);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving) return;
    const values = { url: urlInput.value, name: nameInput.value, section: sectionInput.hidden ? section : sectionInput.value };
    if (!$('field-url').hidden) {
      const parsed = parseChannelUrl(values.url);
      if (!parsed.ok) { setFeedback(parsed.error, true); return urlInput.focus(); }
    }
    const target = editing;
    const before = new Set(channels.map((c) => c.id));
    saving = true;
    setText($('btn-save'), 'Buscando vídeos…');
    try {
      if (target) await repository.updateChannel(target.id, values);
      else await repository.addChannel(values);
    } catch (error) {
      if ($('field-url').hidden) return say(error.message);
      setFeedback(error.message, true);
      return urlInput.focus();
    } finally {
      saving = false;
      setText($('btn-save'), 'Salvar canal');
    }
    await onChanged();
    // Os canais são agrupados por categoria, então o novo nem sempre é o último.
    const saved = channels.find((c) => (target ? c.id === target.id : !before.has(c.id)));
    // O canal salvo precisa aparecer, mesmo que seja de outra categoria.
    if (filter && saved && saved.section !== filter) { filter = null; render(); }
    if (editing === target) closeForm();
    if (saved && saved.simulated) say(NO_KEY);
    else say(target ? 'Alterações salvas.' : `${saved.name} salvo com ${saved.videoCount} vídeos.`, true);
  });
  $('btn-add').addEventListener('click', () => openForm());
  $('btn-cancel').addEventListener('click', closeForm);

  async function refresh(channel) {
    if (refreshing.has(channel.id)) return;
    refreshing.add(channel.id);
    render();
    try {
      const done = await repository.refreshChannel(channel.id);
      await onChanged();
      say(done ? `Vídeos de ${channel.name} atualizados.` : NO_KEY, done);
    } catch (error) {
      say(`${channel.name}: ${error.message}`);
    } finally {
      refreshing.delete(channel.id);
      render();
    }
  }

  const describe = (c) => {
    const parts = [];
    if (c.section !== NO_SECTION) parts.push(c.section);
    if (c.simulated) parts.push('tocando vídeos de demonstração');
    else {
      const total = c.kind === 'demo' ? c.videos.length : c.videoCount;
      parts.push(`${total} ${total === 1 ? 'vídeo' : 'vídeos'}`);
    }
    if (c.kind === 'user' && !c.simulated) {
const when = new Date(c.fetchedAt);
      const today = when.toDateString() === new Date().toDateString();
      parts.push(today ? `atualizado hoje às ${hhmm(when)}` : `atualizado em ${when.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`);
    }
    return parts.join(', ');
  };

  async function remove(channel) {
    if (confirming !== channel.id) {
      confirming = channel.id;
      render();
      return focusKey(`del-${channel.id}`);
    }
    confirming = null;
    if (editing && editing.id === channel.id) { form.hidden = true; editing = null; }
    try {
      await repository.deleteChannel(channel.id);
    } catch (error) {
      return say(`Não foi possível excluir: ${error.message}`);
    }
    await onChanged();
    $('btn-add').focus();
    say(`${channel.name} foi excluído.`, true);
  }

  function focusKey(key) {
    const node = document.querySelector(`#manage-list [data-key="${CSS.escape(key)}"]`);
    if (node) node.focus();
  }

  function item(c) {
    const asking = confirming === c.id;
    const busy = refreshing.has(c.id);
    const actions = asking ? [
      el('button', { 'data-key': `del-${c.id}`, 'aria-label': `Confirmar exclusão de ${c.name}`, class: 'danger', text: 'Excluir', onclick: () => remove(c) }),
      el('button', { text: 'Manter', onclick: () => { confirming = null; render(); focusKey(`del-${c.id}`); } }),
    ] : [
      c.kind === 'user' ? iconButton('i-refresh', busy ? 'Atualizando…' : 'Atualizar vídeos', { 'data-key': `ref-${c.id}`, 'aria-label': `Atualizar vídeos de ${c.name}`, 'aria-busy': String(busy), onclick: () => refresh(c) }) : '',
      iconButton('i-edit', 'Editar', { 'data-key': `edit-${c.id}`, 'aria-label': `Editar ${c.name}`, onclick: () => openForm(c) }),
      iconButton('i-trash', 'Excluir', { 'data-key': `del-${c.id}`, 'aria-label': `Excluir ${c.name}`, onclick: () => remove(c) }),
    ];
    // A inicial fica atrás da foto e só aparece se ela faltar ou não carregar.
    const photo = c.kind === 'demo' ? 'logo/icon-192.png' : c.photo;
    return el('li', { class: 'channel-card' },
      el('div', { class: 'channel-cover', 'aria-hidden': 'true' }, channelCover(c)),
      el('span', { class: 'channel-photo', 'aria-hidden': 'true', text: c.name.replace(/^@/, '').charAt(0).toUpperCase() }, avatar({ photo })),
      el('div', { class: 'manage-text' }, el('strong', { text: c.name }), el('small', { text: asking ? 'Excluir este canal?' : describe(c) })),
      el('div', { class: 'manage-actions' }, ...actions));
  }

  /** Mesmas abas de Assistir. A escolha vale só para esta tela. */
  function renderFilters() {
    const bar = $('manage-filters');
    const sections = [...new Set(channels.map((c) => c.section))];
    if (!sections.includes(filter)) filter = null; // a categoria deixou de existir
    bar.hidden = sections.length < 2;
    const names = [null, ...sections];
    // Só refaz os botões se as categorias mudarem, para não perder o foco.
    if (bar.children.length !== names.length || names.some((n, i) => bar.children[i].textContent !== (n || 'Todos'))) {
      bar.replaceChildren(...names.map((name) => el('button', { text: name || 'Todos', onclick: () => { filter = name; confirming = null; render(); } })));
    }
    names.forEach((name, i) => bar.children[i].setAttribute('aria-pressed', String(name === filter)));
  }

  function render() {
    renderFilters();
    // Redesenhar troca os botões: devolve o foco ao equivalente.
    const focused = $('manage-list').contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const shown = channels.filter((c) => !filter || c.section === filter);
    const users = shown.filter((c) => c.kind === 'user');
    const demos = shown.filter((c) => c.kind === 'demo');
    $('manage-list').replaceChildren(
      ...(users.length || !filter ? [el('h3', { text: 'Seus canais' })] : []),
      users.length ? el('ul', {}, ...users.map(item)) : filter ? '' : el('p', { class: 'hint', text: 'Nenhum ainda. Selecione Adicionar canal e cole um link do YouTube.' }),
      ...(demos.length ? [el('h3', { text: 'Demonstração' }), el('ul', {}, ...demos.map(item))] : []),
    );
    if (focused) focusKey(focused);
  }

  return {
    setChannels(list) { channels = list; render(); },
    /** Usado pelo botão Voltar. Retorna true se havia algo a fechar. */
    closeForm,
    isEditing: () => !form.hidden,
  };
}
