// Fotos de cada comida: guarda una miniatura y suma al diario lo que Claude reconoce.
import { COMIDAS, MAX_FOTOS, deAlimento, ponerFoto, sumarDeFoto } from './diario.js';
import { abrirAnalisis } from './foto.js';
import { $ } from './ui.js';

const ERRORES = {
  cancelled: 'Paraste el análisis.',
  not_granted: 'No diste permiso para usar Claude.',
  rate_limited: 'Llegaste al límite de Claude por ahora. Probá más tarde.',
  image_rejected: 'Claude no pudo leer esa imagen.',
  session_expired: 'Tu sesión venció. Volvé a entrar a Claude.',
};
const LADO_ANALISIS = 1280, LADO_MINIATURA = 200;

// Redibujar la foto la achica y le quita los metadatos, incluida la ubicación.
async function dibujar(imagen, lado, cuadrada) {
  const { width: w, height: h } = imagen, corto = Math.min(w, h);
  const escala = Math.min(1, lado / Math.max(w, h)), c = document.createElement('canvas');
  c.width = cuadrada ? lado : Math.round(w * escala);
  c.height = cuadrada ? lado : Math.round(h * escala);
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  if (cuadrada) x.drawImage(imagen, (w - corto) / 2, (h - corto) / 2, corto, corto, 0, 0, lado, lado);
  else x.drawImage(imagen, 0, 0, c.width, c.height);
  return c;
}

const unir = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0]);

// `guardar(fecha, cambio)` aplica un cambio al día; `pintar()` redibuja el diario.
export function crearFotos(app, { guardar, pintar }) {
  const avisos = new Map(); // "fecha/comida" -> { texto, boton, accion }
  const controles = new Map(); // id de foto -> AbortController
  const quitadas = new Set(); // fotos que se sacaron: ya no se avisa nada sobre ellas
  const analisis = abrirAnalisis().catch(() => null);
  let destino = null, tabla = null;

  const avisar = (t, texto, boton = 'Cerrar', accion = null) => {
    if (quitadas.has(t.id)) return;
    const clave = `${t.fecha}/${t.comida}`;
    avisos.set(clave, { id: t.id, texto, boton, ocupado: !!controles.get(t.id), accion: accion ?? (() => { avisos.delete(clave); pintar(); }) });
    pintar();
  };
  async function alimentos() {
    tabla ??= fetch('alimentos.json').then((r) => { if (!r.ok) throw new Error('alimentos'); return r.json(); });
    try { return await tabla; } catch (e) { tabla = null; throw e; }
  }

  async function seguir(t) {
    try {
      if (!t.resultado) {
        const control = new AbortController();
        controles.set(t.id, control);
        avisar(t, 'Mirando la foto… puede tardar un minuto.', 'Parar', () => control.abort());
        const analizar = await analisis;
        if (!analizar) {
          controles.delete(t.id);
          return avisar(t, window.claude ? 'Acá no se pueden reconocer fotos. La foto quedó guardada: sumá los alimentos con el +.'
            : 'La foto quedó guardada. En esta versión no se reconoce sola: sumá los alimentos con el +.');
        }
        t.resultado = await analizar(t.foto, await alimentos(), control.signal);
        // Los ids se fijan una sola vez: reintentar el guardado no duplica.
        t.items = t.resultado.encontrados.map(({ alimento, gramos }) => ({ id: crypto.randomUUID(), comida: t.comida, ...deAlimento(alimento, gramos), foto: t.id }));
        controles.delete(t.id);
      }
      const { faltan, dudas } = t.resultado, n = t.items.length;
      if (n) await guardar(t.fecha, (d) => sumarDeFoto(d, t.fecha, t.id, t.items));
      avisar(t, [
        n ? `Sumé ${n === 1 ? '1 alimento' : `${n} alimentos`} por la foto. Es una estimación: tocá cada uno para corregir los gramos.` : '',
        faltan.length ? `No está en la tabla: ${unir(faltan)}. Podés sumar algo parecido con el +.` : '',
        !n && !faltan.length ? 'No encontré comida en esa foto.' : '',
        n ? dudas.join(' ') : '',
      ].filter(Boolean).join(' '));
    } catch (e) {
      controles.delete(t.id);
      avisar(t, t.resultado ? 'No se pudieron guardar los alimentos.' : `${ERRORES[e?.code] ?? 'No se pudo analizar la foto.'} La foto quedó guardada.`, 'Reintentar', () => seguir(t));
    }
  }

  $('archivo').onchange = async () => {
    const archivo = $('archivo').files[0], t = { ...destino, id: crypto.randomUUID() };
    $('archivo').value = '';
    if (!archivo) return;
    let img;
    try {
      const imagen = await createImageBitmap(archivo);
      const mini = await dibujar(imagen, LADO_MINIATURA, true), grande = await dibujar(imagen, LADO_ANALISIS, false);
      imagen.close();
      img = mini.toDataURL('image/jpeg', 0.65);
      t.foto = await new Promise((si) => grande.toBlob(si, 'image/jpeg', 0.85));
      if (!t.foto) throw new Error('imagen');
    } catch { return avisar(t, 'No se pudo leer esa imagen. Probá con otra.'); }
    if (!app.almacen?.hayLugar()) return avisar(t, 'No entran más fotos en este dispositivo. Quitá alguna de días anteriores.');
    try {
      await guardar(t.fecha, (d) => {
        if ((d?.fotos?.length ?? 0) >= MAX_FOTOS) throw new Error('maximo');
        return ponerFoto(d, t.fecha, { id: t.id, comida: t.comida, img });
      });
    } catch (e) { return avisar(t, e.message === 'maximo' ? `Podés guardar hasta ${MAX_FOTOS} fotos por día.` : 'No se pudo guardar la foto. Probá de nuevo.'); }
    seguir(t);
  };

  $('aviso-foto-si').onclick = () => {
    $('aviso-foto').close();
    app.cambiarPreferencias((p) => ({ version: 1, ...p, aviso_foto: true })).catch(() => {});
    $('archivo').click();
  };
  $('aviso-foto-no').onclick = () => $('aviso-foto').close();

  return {
    aviso: (fecha, comida) => avisos.get(`${fecha}/${comida}`),
    quitar(id) {
      quitadas.add(id);
      controles.get(id)?.abort();
      for (const [clave, a] of avisos) if (a.id === id) avisos.delete(clave);
    },
    elegir(fecha, comida) {
      destino = { fecha, comida };
      if (app.preferencias?.aviso_foto) return $('archivo').click();
      $('aviso-foto-texto').textContent = window.claude
        ? `Claude mira la foto, estima los gramos y suma los alimentos en ${COMIDAS[comida]} con los valores de la tabla. Usa tu límite de Claude. Es una estimación: revisá los gramos.`
        : 'La foto queda en miniatura, solo en este dispositivo. En esta versión no se reconoce sola: los alimentos los sumás con el +.';
      $('aviso-foto').showModal();
    },
  };
}
