// Servidor local sem dependências. Usa os mesmos cabeçalhos do vercel.json,
// para que problemas de política (CSP, Referer) apareçam antes da publicação.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';

try {
  process.loadEnvFile(fileURLToPath(new URL('../.env.local', import.meta.url)));
} catch { /* sem .env.local: o app funciona, mas sem importar vídeos */ }
const { GET: channelApi } = await import('../api/channel.js');

const root = fileURLToPath(new URL('../public', import.meta.url));
const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const headers = Object.fromEntries(config.headers[0].headers.map((h) => [h.key, h.value]));
const port = Number(process.env.PORT) || 3000;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

const server = createServer(async (req, res) => {
  if (req.url.startsWith('/api/channel')) {
    const result = await channelApi(new Request(`http://localhost${req.url}`, { headers: { 'sec-fetch-site': req.headers['sec-fetch-site'] || '' } }));
    res.writeHead(result.status, Object.fromEntries(result.headers));
    return res.end(await result.text());
  }
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(root + sep)) throw new Error('fora da pasta pública');
    const body = await readFile(file);
    res.writeHead(200, { ...headers, 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Não encontrado');
  }
});

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE'
    ? `A porta ${port} já está em uso. Feche o outro programa ou defina outra porta (veja o README).`
    : error.message);
  process.exit(1);
});

server.listen(port, () => {
  console.log(`\nGNZ.TV rodando. Para encerrar: Ctrl + C\n\n  Neste computador:  http://localhost:${port}`);
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list) {
      if (net.family === 'IPv4' && !net.internal) console.log(`  Na mesma rede:     http://${net.address}:${port}`);
    }
  }
  console.log(`\n  Importação do YouTube: ${process.env.YOUTUBE_API_KEY ? 'chave encontrada' : 'sem chave (veja o README, item 6)'}\n`);
});
