// Búsqueda y cuentas de alimentos. Funciones puras: no tocan la pantalla.
export const FUENTES = {
  sara2: {
    nombre: 'SARA 2, Ministerio de Salud de la Nación (2022)',
    enlace: 'https://creativecommons.org/licenses/by-nc-sa/2.5/ar/', licencia: 'CC BY-NC-SA 2.5 AR',
    tipo_hidratos: 'disponibles',
  },
};
export const PORCION_BASE_G = 100;
export const ESTADOS = { crudo: 'Crudo', cocido: 'Cocido', listo: 'Listo para comer', seco: 'Sin preparar', sin_especificar: 'Sin aclarar' };
const NUTRIENTES = ['kcal', 'proteina_g', 'hidratos_g', 'grasa_g', 'fibra_g', 'sodio_mg', 'alcohol_g'];
const ORDEN = Object.keys(ESTADOS);

export const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const palabras = (s) => normalizar(s).match(/[a-z0-9]+/g) ?? [];
const raiz = (p) => (p.length < 4 ? p : p.replace(/([lnrdj])es$|s$/, '$1'));
const IGNORAR = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'y', 'o', 'a', 'al', 'en']);

export const etiqueta = (a) => (a.metodo ? `${ESTADOS[a.estado]}, ${a.metodo}` : ESTADOS[a.estado]);

// Agrupa las versiones de un mismo alimento (crudo, hervido, al horno).
export function agrupar(alimentos) {
  const familias = new Map();
  for (const a of alimentos) {
    const clave = `${a.grupo}|${normalizar(a.familia)}`;
    if (!familias.has(clave)) familias.set(clave, { clave, nombre: a.familia.replace(/, PROMEDIO/, ' (promedio)').replace('PROMEDIO', 'promedio'), grupo: a.grupo, versiones: [] });
    familias.get(clave).versiones.push(a);
  }
  return [...familias.values()].map((f) => {
    f.versiones.sort((a, b) => ORDEN.indexOf(a.estado) - ORDEN.indexOf(b.estado));
    const propias = palabras(f.nombre).map(raiz);
    const otras = f.versiones.flatMap((a) => palabras(`${a.nombre} ${a.sinonimos} ${a.metodo} ${ESTADOS[a.estado]}`)).map(raiz);
    return { ...f, propias, otras: [...new Set(otras)] };
  });
}

// Todas las palabras tienen que aparecer. Primero lo que empieza igual y lo más simple.
export function buscar(familias, consulta) {
  const todas = palabras(consulta), utiles = todas.filter((p) => !IGNORAR.has(p));
  const pedidas = (utiles.length ? utiles : todas).map(raiz);
  if (!pedidas.length) return [];
  const encontradas = [];
  for (const f of familias) {
    let puntos = 0;
    const esta = pedidas.every((p) => {
      const i = f.propias.indexOf(p);
      if (i >= 0) puntos += Math.min(i, 4) * 10;
      else if (f.otras.includes(p)) puntos += 25;
      else if (f.propias.some((x) => x.startsWith(p))) puntos += 40;
      else if (f.otras.some((x) => x.startsWith(p))) puntos += 60;
      else return false;
      return true;
    });
    if (!esta) continue;
    if (f.versiones.length > 1) puntos -= 12;
    if (/fórmula|materna/i.test(f.nombre)) puntos += 200; // para bebés: que no tape lo demás
    encontradas.push([puntos + Math.min(f.nombre.length, 80) / 10, f]);
  }
  return encontradas.sort((a, b) => a[0] - b[0] || a[1].nombre.localeCompare(b[1].nombre, 'es')).map(([, f]) => f);
}

// Valores para esa cantidad. Un dato que falta sigue faltando: nunca pasa a ser 0.
export function porGramos(alimento, gramos) {
  if (!(gramos > 0)) return null;
  return Object.fromEntries(NUTRIENTES.map((n) => [n, alimento[n] == null ? null : (alimento[n] * gramos) / PORCION_BASE_G]));
}

export function avisos(familia, alimento) {
  const hay = (e) => familia.versiones.some((a) => a.estado === e);
  const lista = [];
  if (alimento.estado === 'crudo' && !hay('cocido')) lista.push('crudo_solo');
  if (alimento.estado === 'cocido' && !hay('crudo')) lista.push('cocido_solo');
  if (alimento.estado === 'seco') lista.push('seco');
  if (alimento.estado === 'sin_especificar') lista.push('sin_aclarar');
  if (alimento.estado === 'cocido') lista.push('aceite');
  if (!alimento.verificado) lista.push('no_cierra');
  return lista;
}

// Si falta la versión cocida: parecidos del mismo grupo que sí la tienen.
export function alternativas(familias, familia) {
  if (familia.versiones.some((a) => a.estado === 'cocido')) return [];
  return familias.filter((f) => f !== familia && f.grupo === familia.grupo && f.propias[0] === familia.propias[0]
    && f.versiones.some((a) => a.estado === 'cocido')).slice(0, 3);
}
