// GET /api/channel?url=youtube.com/@canal
// Função da Vercel. Localmente, scripts/serve.js chama este mesmo arquivo.
import { importChannel, ImportError } from '../server/youtube.js';

export async function GET(request) {
  const json = (status, body, cache = 'no-store') => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' },
  });
  // Impede que outros sites usem a função (e a cota) pelo navegador.
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json(403, { code: 'forbidden', error: 'Acesso negado.' });
  try {
    const result = await importChannel(new URL(request.url, 'http://localhost').searchParams.get('url'), {
      key: (process.env.YOUTUBE_API_KEY || '').trim(),
      country: request.headers.get('x-vercel-ip-country'),
    });
    return json(200, result, 'private, max-age=60');
  } catch (error) {
    if (error instanceof ImportError) return json(error.status, { code: error.code, error: error.message });
    console.error('Falha na importação:', error.message);
    return json(500, { code: 'internal', error: 'Erro inesperado ao buscar o canal.' });
  }
}
