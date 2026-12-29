// Reparto de macros elegido por la persona. Funciones puras.
import { calcularPlan, macrosDesdePorcentajes } from './calculos.js';

export const MACROS = ['proteina', 'hidratos', 'grasa'];
export const MAS_PROTEINA = { proteina: 30, hidratos: 45, grasa: 25 };
export const RECOMENDADO = { perfil: 'recomendado' };

// Reparte `total` en enteros, proporcional a los pesos, sin perder ni sumar puntos.
function enteros(total, pesos) {
  const suma = pesos.reduce((a, b) => a + b, 0);
  const exactos = pesos.map((p) => (suma ? (total * p) / suma : total / pesos.length));
  const r = exactos.map(Math.floor);
  const orden = exactos.map((x, i) => [x - r[i], i]).sort((a, b) => b[0] - a[0]);
  for (let i = 0, falta = total - r.reduce((a, b) => a + b, 0); i < falta; i++) r[orden[i][1]]++;
  return r;
}

export function redondear100(pct) {
  const r = enteros(100, MACROS.map((m) => pct[m]));
  return Object.fromEntries(MACROS.map((m, i) => [m, r[i]]));
}

export function puedeMover(macro, bloqueados) {
  return !bloqueados.includes(macro) && MACROS.some((m) => m !== macro && !bloqueados.includes(m));
}

// Mueve un macro y ajusta los no bloqueados para que siempre sumen 100.
export function mover(pct, macro, valor, bloqueados = []) {
  if (!puedeMover(macro, bloqueados)) return pct;
  const libres = MACROS.filter((m) => m !== macro && !bloqueados.includes(m));
  const fijo = MACROS.filter((m) => m !== macro && bloqueados.includes(m)).reduce((s, m) => s + pct[m], 0);
  const nuevo = Math.min(Math.max(Math.round(valor), 0), 100 - fijo);
  const resto = enteros(100 - fijo - nuevo, libres.map((m) => pct[m]));
  return { ...pct, [macro]: nuevo, ...Object.fromEntries(libres.map((m, i) => [m, resto[i]])) };
}

const valido = (p) => MACROS.every((m) => Number.isInteger(p?.[m]) && p[m] >= 0)
  && MACROS.reduce((s, m) => s + p[m], 0) === 100;

// Completa los perfiles guardados por la versión 1 y descarta repartos dañados.
export function migrar(guardado) {
  if (!guardado) return null;
  const { perfil, pct } = guardado.reparto ?? {};
  const reparto =
    perfil === 'mas_proteina' ? { perfil, pct: MAS_PROTEINA }
    : perfil === 'personalizado' && valido(pct) ? { perfil, pct }
    : RECOMENDADO;
  return { ...guardado, version: 2, reparto };
}

export function conReparto(plan, reparto = RECOMENDADO) {
  if (!plan.ok || !reparto.pct) return plan;
  return { ...plan, porcentajes: reparto.pct, macros: macrosDesdePorcentajes(plan.kcal, reparto.pct) };
}

export function planDe(persona) {
  return conReparto(calcularPlan(persona, persona.objetivo, persona.ajuste), persona.reparto);
}
