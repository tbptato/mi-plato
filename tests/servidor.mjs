// Servidor local de prueba. / simula GitHub Pages; /claude/ simula Claude con respuestas falsas;
// /roto/ simula Claude sin acceso a la base.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, basename } from 'node:path';

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const FALSO = `<script>
window.claude = { use: async (n) => ({
  db: { doc: (r) => ({
    get: async () => { const v = localStorage.getItem('db:' + r); return { exists: !!v, data: () => JSON.parse(v), metadata: { fromCache: false } }; },
    set: async (v) => localStorage.setItem('db:' + r, JSON.stringify(v)) }) },
  user: { id: async () => 'prueba' },
  sample: { limits: async () => ({ images: { mediaTypes: ['image/jpeg', 'image/png'] } }),
    json: async () => ({ alimentos: [{ nombre: 'milanesa <b>de carne</b>', estado: 'cocido', metodo: 'al horno', min: 120, probable: 150, max: 190, confianza: 'media' }], dudas: ['¿Le pusiste aceite?'] }) },
}[n] ?? null) };
</script>`;

createServer(async (req, res) => {
  const ruta = new URL(req.url, 'http://x').pathname;
  const archivo = ruta.endsWith('/') ? 'index.html' : basename(ruta);
  try {
    let cuerpo = await readFile(join(import.meta.dirname, '../app', archivo));
    if (archivo === 'index.html' && ruta.startsWith('/claude/')) cuerpo = cuerpo.toString().replace('<head>', '<head>' + FALSO);
    if (archivo === 'index.html' && ruta.startsWith('/roto/')) cuerpo = cuerpo.toString().replace('<head>', '<head><script>window.claude={use:async()=>null}</script>');
    res.writeHead(200, { 'content-type': TIPOS[extname(archivo)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(cuerpo);
  } catch { res.writeHead(404).end(); }
}).listen(4173, '127.0.0.1');
