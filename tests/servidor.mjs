// Servidor local de prueba. / simula GitHub Pages; /claude/ simula Claude con respuestas falsas;
// /roto/ simula Claude sin acceso a la base.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, basename } from 'node:path';

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const FALSO = `<script>
window.claude = { hot: { snapshot: (f) => { window.foto = f; }, ready: (f) => { const d = sessionStorage.getItem('hot'); sessionStorage.removeItem('hot'); f(d ? JSON.parse(d) : {}); } }, use: async (n) => ({
  db: { collection: (c) => { const k = (id) => 'db:' + c + '/' + id, meta = { fromCache: false };
    const snap = (id) => { const v = localStorage.getItem(k(id)); return { id, exists: !!v, data: () => v ? Object.freeze(JSON.parse(v)) : undefined, metadata: meta }; };
    if (c.split('/').length % 2 === 0) throw new TypeError('ruta de documento: ' + c);
    const consulta = (min, max) => ({ orderBy: () => consulta(min, max), where: (f, op, v) => consulta(v, max), limit: (n) => consulta(min, n),
      get: async () => { const docs = Object.keys(localStorage).filter((x) => x.startsWith(k('')) && !x.slice(k('').length).includes('/')).map((x) => snap(x.slice(k('').length))).filter((d) => min == null || d.data().id > min).sort((a, b) => a.id < b.id ? -1 : 1).slice(0, max); return { docs, size: docs.length, metadata: meta }; } });
    return { ...consulta(null, 1000), doc: (id) => ({ get: async () => snap(id), set: async (v) => { if (window.fallar) throw { code: 'unavailable' }; localStorage.setItem(k(id), JSON.stringify(v)); }, delete: async () => localStorage.removeItem(k(id)) }) }; } },
  downloads: { save: async (x) => { window.descargado = x; return { status: 'saved' }; } },
  user: { id: async () => 'prueba' },
  sample: { limits: async () => ({ images: { mediaTypes: ['image/jpeg', 'image/png'] } }),
    json: async (pedido, o) => { window.pedido = pedido; window.enviada = o.images[0];
      await new Promise((si, no) => { setTimeout(si, window.demora ?? 300); o.signal.addEventListener('abort', () => no({ code: 'cancelled' })); });
      if (window.fallaIA) throw { code: window.fallaIA };
      const n = (t) => Number(pedido.split('\\n').find((l) => l.endsWith('|' + t)).split('|')[0]), g = { min: 100, probable: 150, max: 200, confianza: 'media' };
      return { alimentos: [{ ...g, n: n('Papa, hervida'), nombre: 'papa', estado: 'cocido' }, { ...g, n: n('Papa, cruda'), nombre: 'papa <b>rara</b>', estado: 'cocido' }, { ...g, n: null, nombre: 'salsa casera', estado: 'cocido' }], dudas: ['¿Le pusiste aceite?'] }; } },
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
