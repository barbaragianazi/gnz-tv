// Cadastro, edição e exclusão de canais.
import { parseChannelUrl } from '../core/youtube-url.js';
import { $, el, setText, showNotice } from './dom.js';

const NO_KEY = 'O canal está salvo, mas o servidor ainda não tem a chave do YouTube. Enquanto isso, ele toca vídeos de demonstração.';

export function createManage({ repository, onChanged }) {
  const form = $('channel-form');
  const urlInput = $('input-url');
  const nameInput = $('input-name');
  const feedback = $('url-feedback');
  let editing = null;
  let confirming = null;
  let channels = [];
  let opener = null;
  let saving = false;
  const refreshing = new Set();

  function setFeedback(text, isError = false) {
    setText(feedback, text);
    feedback.classList.toggle('error', isError);
    urlInput.setAttribute('aria-invalid', String(isError));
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
    setFeedback('');
    showNotice($('manage-message'), null);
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
    const values = { url: urlInput.value, name: nameInput.value };
    if (!$('field-url').hidden) {
      const parsed = parseChannelUrl(values.url);
      if (!parsed.ok) { setFeedback(parsed.error, true); return urlInput.focus(); }
    }
    const target = editing;
    saving = true;
    setText($('btn-save'), 'Buscando vídeos…');
    try {
      if (target) await repository.updateChannel(target.id, values);
      else await repository.addChannel(values);
    } catch (error) {
      if ($('field-url').hidden) return showNotice($('manage-message'), error.message);
      setFeedback(error.message, true);
      return urlInput.focus();
    } finally {
      saving = false;
      setText($('btn-save'), 'Salvar canal');
    }
    await onChanged();
    if (editing === target) closeForm();
    const saved = target ? channels.find((c) => c.id === target.id) : channels[channels.length - 1];
    if (saved && saved.simulated) showNotice($('manage-message'), NO_KEY);
    else showNotice($('manage-message'), target ? 'Alterações salvas.' : `${saved.name} salvo com ${saved.videos.length} vídeos.`, true);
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
      showNotice($('manage-message'), done ? `Vídeos de ${channel.name} atualizados.` : NO_KEY, done);
    } catch (error) {
      showNotice($('manage-message'), `${channel.name}: ${error.message}`);
    } finally {
      refreshing.delete(channel.id);
      render();
    }
  }

  const describe = (c) => {
    if (c.kind === 'demo') return 'Canal de demonstração';
    const link = c.url.replace('https://www.', '');
    if (c.simulated) return `${link} (tocando vídeos de demonstração)`;
    const when = new Date(c.fetchedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `${link}, ${c.videos.length} vídeos, atualizado em ${when}`;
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
      return showNotice($('manage-message'), `Não foi possível excluir: ${error.message}`);
    }
    await onChanged();
    $('btn-add').focus();
    showNotice($('manage-message'), `${channel.name} foi excluído.`, true);
  }

  function focusKey(key) {
    const node = document.querySelector(`#manage-list [data-key="${CSS.escape(key)}"]`);
    if (node) node.focus();
  }

  function render() {
    // Redesenhar troca os botões: devolve o foco ao equivalente.
    const focused = $('manage-list').contains(document.activeElement) ? document.activeElement.dataset.key : null;
    $('manage-list').replaceChildren(...channels.map((c) => {
      const asking = confirming === c.id;
      return el('li', {},
        el('div', {}, el('strong', { text: c.name }),
          el('small', { text: describe(c) })),
        el('div', { class: 'row' },
          el('button', { 'data-key': `edit-${c.id}`, 'aria-label': `Editar ${c.name}`, text: 'Editar', onclick: () => openForm(c) }),
          c.kind === 'user' ? el('button', { 'data-key': `ref-${c.id}`, 'aria-label': `Atualizar vídeos de ${c.name}`, text: refreshing.has(c.id) ? 'Atualizando…' : 'Atualizar vídeos', onclick: () => refresh(c) }) : '',
          el('button', { 'data-key': `del-${c.id}`, 'aria-label': asking ? `Confirmar exclusão de ${c.name}` : `Excluir ${c.name}`, class: asking ? 'danger' : '', text: asking ? 'Confirmar exclusão' : 'Excluir', onclick: () => remove(c) }),
          asking ? el('button', { text: 'Manter', onclick: () => { confirming = null; render(); focusKey(`del-${c.id}`); } }) : ''));
    }));
    if (focused) focusKey(focused);
  }

  return {
    setChannels(list) { channels = list; render(); },
    /** Usado pelo botão Voltar. Retorna true se havia algo a fechar. */
    closeForm,
    isEditing: () => !form.hidden,
  };
}
