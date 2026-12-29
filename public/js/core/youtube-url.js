// Validação do FORMATO da URL. Não consulta o YouTube: não há como saber,
// nesta etapa, se o canal realmente existe.
const HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com'];
const fail = (error) => ({ ok: false, error });

export function parseChannelUrl(input) {
  const text = String(input || '').trim();
  if (!text) return fail('Cole o link de um canal do YouTube.');

  let url;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return fail('Este texto não é um link válido.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return fail('Este texto não é um link válido.');
  if (url.hostname === 'youtu.be') return fail('Este é o link de um vídeo. Cole o link do canal.');
  if (!HOSTS.includes(url.hostname)) return fail('O link precisa ser do youtube.com.');

  let parts;
  try {
    parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return fail('Este link contém caracteres inválidos.');
  }
  const [first = '', second = ''] = parts;
  const done = (type, value, path) => ({ ok: true, type, value, url: `https://www.youtube.com/${path}` });

  if (first.startsWith('@')) {
    if (!/^@[\p{L}\p{M}\p{N}._·-]{3,30}$/u.test(first)) return fail('O nome depois do @ não parece válido.');
    return done('handle', first, first);
  }
  if (first === 'channel') {
    if (!/^UC[\w-]{22}$/.test(second)) return fail('O ID do canal deve começar com UC e ter 24 caracteres.');
    return done('id', second, `channel/${second}`);
  }
  if (first === 'c' || first === 'user') {
    if (!/^[\p{L}\p{M}\p{N}._-]{1,100}$/u.test(second)) return fail('Falta o nome do canal no link.');
    return done(first === 'c' ? 'custom' : 'user', second, `${first}/${second}`);
  }
  if (['watch', 'shorts', 'live', 'embed'].includes(first)) return fail('Este é o link de um vídeo. Cole o link do canal.');
  if (first === 'playlist') return fail('Este é o link de uma playlist. Cole o link do canal.');
  return fail('Use um link como youtube.com/@nomedocanal.');
}
