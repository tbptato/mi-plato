// Ajustes: respaldo, privacidad y accesos a datos y macros.
import { fechaDe } from './diario.js';
import { MAX_BYTES, armarRespaldo, combinarDia, combinarFavoritos, combinarReceta, leerRespaldo } from './respaldo.js';
import { $, encabezado } from './ui.js';

const ERRORES = {
  no_json: 'Ese archivo no es un respaldo de Mi Plato.', otro_archivo: 'Ese archivo no es un respaldo de Mi Plato.',
  version: 'Ese respaldo es de una versión más nueva. Recargá la página y probá de nuevo.',
  danado: 'El archivo está dañado o tiene datos que no son válidos. No se importó nada.',
};
const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// En Claude la página no puede descargar sola: se lo pide a la app. Afuera, descarga común.
async function abrirDescarga() {
  if (window.claude) {
    const descargas = await claude.use('downloads');
    return descargas && ((filename, data) => descargas.save({ filename, data }));
  }
  return async (nombre, datos) => {
    const url = URL.createObjectURL(new Blob([datos], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
}

export function crearAjustes(app) {
  let leido = null, descargar;
  const decir = (t) => { $('respaldo-estado').textContent = t; };

  async function exportar() {
    $('exportar').disabled = true;
    decir('Preparando el archivo…');
    try {
      const [dias, recetas] = await Promise.all([app.almacen.listar('dias'), app.almacen.listar('recetas')]);
      const r = armarRespaldo({ perfil: app.perfil, preferencias: app.preferencias, dias, recetas }, Date.now());
      await descargar(`mi-plato-${fechaDe()}.json`, JSON.stringify(r));
      decir(`Respaldo listo: ${cuantos(dias.length, 'día', 'días')} y ${cuantos(recetas.length, 'receta', 'recetas')}. Tiene datos personales: guardalo en un lugar tuyo.`);
      await app.cambiarPreferencias((p) => ({ version: 1, ...p, respaldo: Date.now() })).catch(() => {});
    } catch (e) {
      decir(e?.code === 'declined' ? 'No se guardó el archivo.'
        : e?.code === 'host_unavailable' ? 'Esta app no puede guardar archivos. Abrí Mi Plato en un navegador o en la computadora.'
          : 'No se pudo hacer el respaldo. Probá de nuevo.');
    }
    $('exportar').disabled = false;
  }

  $('exportar').onclick = exportar;
  $('importar').onchange = async () => {
    const archivo = $('importar').files[0];
    $('importar').value = '';
    $('importar-resumen').hidden = true;
    leido = null;
    if (!archivo) return;
    if (archivo.size > MAX_BYTES) return decir(ERRORES.no_json);
    try { leido = leerRespaldo(await archivo.text()); } catch (e) { return decir(ERRORES[e.message] ?? 'No se pudo leer el archivo.'); }
    decir('');
    const comidas = leido.dias.reduce((s, d) => s + d.items.length, 0);
    $('importar-texto').textContent = `Trae ${cuantos(comidas, 'comida', 'comidas')} en ${cuantos(leido.dias.length, 'día', 'días')}, ${cuantos(leido.recetas.length, 'receta', 'recetas')} y ${cuantos(leido.favoritos.length, 'favorito', 'favoritos')}. Se suma lo que falta y no se borra nada. Si quitaste alguna comida después de hacer el respaldo, vuelve a aparecer.`;
    $('importar-perfil').checked = !app.perfil;
    $('importar-perfil-fila').hidden = !app.perfil || !leido.perfil;
    $('importar-resumen').hidden = false;
    $('importar-si').focus();
  };
  $('importar-no').onclick = () => { leido = null; $('importar-resumen').hidden = true; };
  $('importar-si').onclick = async () => {
    const r = leido, total = r.dias.length + r.recetas.length;
    let hechos = 0;
    $('importar-si').disabled = $('importar-no').disabled = true;
    // La base limita los guardados seguidos: si pide esperar, se espera y se reintenta.
    const uno = async (coleccion, id, cambio) => {
      for (let intento = 0; ; intento++) {
        try { await app.cambiar(coleccion, id, cambio); break; } catch (e) {
          if (intento >= 4 || !['resource_exhausted', 'unavailable'].includes(e?.code)) throw e;
          await new Promise((listo) => setTimeout(listo, 1500 * 2 ** intento));
        }
      }
      decir(`Importando… ${++hechos} de ${total}`);
    };
    try {
      for (const d of r.dias) await uno('dias', d.id, (a) => combinarDia(a, d));
      for (const x of r.recetas) await uno('recetas', x.id, (a) => combinarReceta(a, x));
      await app.cambiarPreferencias((p) => ({ ...combinarFavoritos(p, r.favoritos), desde: p?.desde ?? Date.now() }));
      if (r.perfil && $('importar-perfil').checked && !await app.guardarPerfil(r.perfil)) throw new Error('perfil');
      app.importado();
      leido = null;
      $('importar-resumen').hidden = true;
      decir('Listo: se importó el respaldo.');
      pintar();
    } catch {
      decir(`Se cortó después de ${hechos} de ${total}. Podés tocar Importar otra vez: lo que ya entró no se duplica.`);
    }
    $('importar-si').disabled = $('importar-no').disabled = false;
  };

  function pintar() {
    $('ajustes-accesos').hidden = $('exportar').hidden = !app.perfil;
    $('donde').textContent = `Tus datos se guardan en ${app.almacen?.lugar ?? 'este dispositivo'}. ${window.claude ? 'Nadie más los ve, tampoco otras personas que abran esta página.' : 'No se suben a ningún lado. Si borrás los datos del navegador, se pierden: por eso conviene el respaldo.'}`;
    $('importar').disabled = !app.almacen;
    if (descargar === null) {
      $('exportar').hidden = true;
      decir('Acá no se pueden guardar archivos. Abrí Mi Plato en un navegador para hacer el respaldo.');
    }
  }

  return {
    async abrir() {
      encabezado('Ajustes', app.perfil ? 'Tus datos, tu reparto y tu respaldo.' : 'Traé tus datos desde un respaldo.');
      pintar();
      descargar ??= await abrirDescarga().catch(() => null);
      pintar();
    },
  };
}
