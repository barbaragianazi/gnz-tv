// Ditado pelo microfone do aparelho, com o reconhecimento de voz do navegador.
// Na TV LG a página não tem acesso ao microfone do controle: lá quem ouve é a
// própria TV, que escreve o texto no campo em foco. Por isso este botão não
// aparece na interface de TV.
const ERRORS = {
  'not-allowed': 'O microfone está bloqueado. Libere o microfone para este site nas permissões do navegador.',
  'service-not-allowed': 'O ditado está desligado neste aparelho. Use o microfone do teclado.',
  'audio-capture': 'Nenhum microfone foi encontrado neste aparelho.',
  'no-speech': 'Não ouvi nada. Toque no microfone e fale de novo.',
  network: 'Não foi possível reconhecer a voz agora. Verifique a conexão ou digite.',
  'language-not-supported': 'Este navegador não reconhece voz em português.',
};
const FAILED = 'Não foi possível usar o microfone. Digite a busca.';

export function createVoice({ onText, onChange, onError }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let current = null;

  function finish(session) {
    if (current !== session) return;
    current = null;
    onChange(false);
  }

  function start() {
    if (current) return;
    if (!window.isSecureContext) return onError('O microfone só funciona no endereço publicado, que começa com https. Aqui, digite a busca.');
    const session = new Recognition();
    session.lang = 'pt-BR';
    session.interimResults = true;
    session.onresult = (event) => {
      if (current !== session) return;
      const results = [...event.results];
      onText(results.map((r) => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, ''));
      if (results.every((r) => r.isFinal)) session.stop();
    };
    session.onerror = (event) => {
      if (current === session && event.error !== 'aborted') onError(ERRORS[event.error] || FAILED, event.error);
    };
    session.onend = () => finish(session);
    current = session;
    onChange(true);
    try {
      session.start();
    } catch (error) {
      onError(FAILED, error.message);
      finish(session);
    }
  }

  function cancel() {
    if (!current) return false;
    const session = current;
    finish(session);
    session.abort();
    return true;
  }

  return { supported: !!Recognition, start, cancel, get listening() { return !!current; } };
}
