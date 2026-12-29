// Pede ao servidor os vídeos de um canal. O navegador não conhece a chave.
export async function importChannel(url) {
  let response;
  try {
    response = await fetch(`/api/channel?url=${encodeURIComponent(url)}`);
  } catch {
    throw Object.assign(new Error('Sem conexão com o servidor. Tente novamente.'), { code: 'network' });
  }
  const body = await response.json().catch(() => null);
  if (response.ok && body && Array.isArray(body.videos)) return body;
  // 404 sem JSON: site publicado sem a função.
  throw Object.assign(new Error((body && body.error) || 'O servidor não respondeu como esperado.'), {
    code: (body && body.code) || (response.status === 404 ? 'not_configured' : 'internal'),
  });
}
