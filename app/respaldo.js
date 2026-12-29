// Respaldo en JSON. Importar solo suma lo que falta: nunca borra ni reemplaza comidas.
import { SIN_OBJETIVO } from './calculos.js';
import { MAX_FOTOS, limpiarAcceso, limpiarDia, limpiarReceta } from './diario.js';
import { migrar } from './reparto.js';

export const MAX_BYTES = 60 * 1024 * 1024;

export function armarRespaldo({ perfil, preferencias, dias, recetas }, ahora) {
  // El identificador conserva el primer nombre para que sirvan los respaldos anteriores.
  return { app: 'mi-plato', version: 1, exportado: new Date(ahora).toISOString(), perfil,
    favoritos: preferencias?.favoritos ?? [], dias, recetas };
}

const entre = (n, a, b) => Number.isFinite(n) && n >= a && n <= b;

export function limpiarPerfil(p) {
  if (!p || !['hombre', 'mujer'].includes(p.sexo) || !entre(p.edad, 18, 110) || !entre(p.peso, 30, 300) || !entre(p.altura, 120, 230)
    || !entre(p.dias, 0, 7) || !entre(p.minutos, 0, 600) || !['fuerza', 'aerobico', 'mixto'].includes(p.tipo)
    || !['mantener', 'bajar', 'subir'].includes(p.objetivo) || !entre(p.ajuste, -0.2, 0.15)
    || !Array.isArray(p.condiciones) || !p.condiciones.every((c) => SIN_OBJETIVO.includes(c))) return null;
  const { sexo, edad, peso, altura, dias, minutos, tipo, objetivo, ajuste, condiciones, reparto } = p;
  return migrar({ sexo, edad, peso, altura, dias, minutos, tipo, objetivo, ajuste, condiciones, reparto });
}

// Si algo está dañado se rechaza todo el archivo, para no importar datos a medias sin avisar.
export function leerRespaldo(textoJson) {
  let r;
  try { r = JSON.parse(textoJson); } catch { throw new Error('no_json'); }
  if (r?.app !== 'mi-plato') throw new Error('otro_archivo');
  if (r.version !== 1) throw new Error('version');
  const lista = (x, limpiar) => {
    if (!Array.isArray(x)) throw new Error('danado');
    const limpios = x.map(limpiar);
    if (limpios.includes(null)) throw new Error('danado');
    return limpios;
  };
  const perfil = r.perfil == null ? null : limpiarPerfil(r.perfil);
  if (r.perfil != null && !perfil) throw new Error('danado');
  return { perfil, favoritos: lista(r.favoritos, limpiarAcceso), dias: lista(r.dias, limpiarDia), recetas: lista(r.recetas, limpiarReceta) };
}

export function combinarDia(actual, delRespaldo) {
  const juntar = (a = [], b = []) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];
  const fotos = juntar(actual?.fotos, delRespaldo.fotos).slice(0, MAX_FOTOS);
  return { version: 1, id: delRespaldo.id, items: juntar(actual?.items, delRespaldo.items), ...(fotos.length ? { fotos } : {}) };
}
export const combinarReceta = (actual, delRespaldo) => (actual && actual.guardada >= delRespaldo.guardada ? actual : delRespaldo);
export function combinarFavoritos(p, favoritos) {
  const actuales = p?.favoritos ?? [];
  return { version: 1, ...p, favoritos: [...actuales, ...favoritos.filter((f) => !actuales.some((a) => a.tipo === f.tipo && a.ref === f.ref))].slice(0, 100) };
}
