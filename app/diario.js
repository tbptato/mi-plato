// Diario, recetas y favoritos. Funciones puras: no tocan la pantalla ni guardan.
import { etiqueta } from './alimentos.js';

export const COMIDAS = { desayuno: 'Desayuno', almuerzo: 'Almuerzo', merienda: 'Merienda', cena: 'Cena', colacion: 'Colación' };
export const NUTRIENTES = ['kcal', 'proteina_g', 'hidratos_g', 'grasa_g', 'fibra_g', 'sodio_mg', 'alcohol_g'];
const OBLIGATORIOS = NUTRIENTES.slice(0, 4);
const MAX_RECIENTES = 12, MAX_FAVORITOS = 100;
export const MAX_CANTIDAD = { g: 5000, porcion: 50 };

export const comidaPorHora = (h) => (h < 5 ? 'cena' : h < 11 ? 'desayuno' : h < 16 ? 'almuerzo' : h < 20 ? 'merienda' : 'cena');

// Fechas como AAAA-MM-DD en la hora local de la persona.
export function fechaDe(d = new Date()) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
export function aDate(fecha) {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(a, m - 1, d, 12); // mediodía: el cambio de hora no corre el día
}
export function moverFecha(fecha, dias) {
  const d = aDate(fecha);
  d.setDate(d.getDate() + dias);
  return fechaDe(d);
}
export const esFecha = (f) => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && fechaDe(aDate(f)) === f;

const base = (o) => Object.fromEntries(NUTRIENTES.map((n) => [n, o[n] ?? null]));

// Cada registro guarda sus valores: el historial no cambia si después cambia la receta o la tabla.
export function deAlimento(a, gramos) {
  return { tipo: 'alimento', ref: a.id, nombre: a.familia.replace(', PROMEDIO', ''), detalle: etiqueta(a), unidad: 'g', cantidad: gramos, base: base(a) };
}
export function deReceta(r, cantidad, unidad) {
  return { tipo: 'receta', ref: r.id, nombre: r.nombre, detalle: 'Receta', unidad, cantidad, base: unidad === 'g' ? por100(r) : porPorcion(r) };
}

export function valores(item) {
  const veces = item.cantidad / (item.unidad === 'g' ? 100 : 1);
  return Object.fromEntries(NUTRIENTES.map((n) => [n, item.base[n] == null ? null : item.base[n] * veces]));
}

// Si a un sumando le falta un dato, el total de ese dato también falta.
export function sumar(items) {
  const total = Object.fromEntries(NUTRIENTES.map((n) => [n, 0]));
  for (const v of items.map(valores)) for (const n of NUTRIENTES) total[n] = total[n] === null || v[n] === null ? null : total[n] + v[n];
  return total;
}

const dividir = (v, k) => Object.fromEntries(NUTRIENTES.map((n) => [n, v[n] === null ? null : v[n] * k]));
export const porPorcion = (r) => dividir(sumar(r.items), 1 / r.porciones);
// Solo con el plato pesado ya terminado: al cocinar cambia el agua y sumar los ingredientes daría mal.
export const por100 = (r) => (r.peso_final ? dividir(sumar(r.items), 100 / r.peso_final) : null);

export const cantidadTexto = (i) => {
  const n = i.cantidad.toLocaleString('es-AR', { maximumFractionDigits: 2 });
  return i.unidad === 'g' ? `${n} g` : `${n} ${i.cantidad === 1 ? 'porción' : 'porciones'}`;
};
export const cantidadValida = (n, unidad) => Number.isFinite(n) && n > 0 && n <= MAX_CANTIDAD[unidad];

// Un día siempre conserva lo que no se está cambiando: comidas y fotos.
function conDia(dia, fecha, cambios = {}) {
  const { items = [], fotos = [] } = { items: dia?.items, fotos: dia?.fotos, ...cambios };
  return { version: 1, id: fecha, items, ...(fotos.length ? { fotos } : {}) };
}

// Agrega, o reemplaza si ya estaba: reintentar no duplica.
export function ponerItem(dia, fecha, item) {
  const items = dia?.items ?? [];
  const i = items.findIndex((x) => x.id === item.id);
  return conDia(dia, fecha, { items: i < 0 ? [...items, item] : items.with(i, item) });
}
export function quitarItem(dia, fecha, id) {
  return conDia(dia, fecha, { items: (dia?.items ?? []).filter((x) => x.id !== id) });
}

// Fotos: miniaturas dentro del día. Los alimentos que salieron de una foto llevan su id en `foto`.
export const MAX_FOTOS = 15;
export function ponerFoto(dia, fecha, foto) {
  return conDia(dia, fecha, { fotos: [...(dia?.fotos ?? []).filter((x) => x.id !== foto.id), foto] });
}
export function quitarFoto(dia, fecha, id, conAlimentos) {
  return conDia(dia, fecha, { fotos: (dia?.fotos ?? []).filter((x) => x.id !== id),
    ...(conAlimentos ? { items: (dia?.items ?? []).filter((x) => x.foto !== id) } : {}) });
}
// Si la foto se quitó mientras se analizaba, no se suma nada.
export function sumarDeFoto(dia, fecha, id, items) {
  return dia?.fotos?.some((x) => x.id === id) ? items.reduce((d, i) => ponerItem(d, fecha, i), dia) : conDia(dia, fecha);
}

// Preferencias: favoritos, recientes y fechas del respaldo.
const mismo = (a, b) => a.tipo === b.tipo && a.ref === b.ref;
const acceso = ({ tipo, ref, unidad, cantidad }) => ({ tipo, ref, unidad, cantidad });
export const esFavorito = (p, x) => !!p?.favoritos?.some((f) => mismo(f, x));
export function alternarFavorito(p, x) {
  const favoritos = p?.favoritos ?? [];
  return { version: 1, ...p, favoritos: esFavorito(p, x) ? favoritos.filter((f) => !mismo(f, x)) : [acceso(x), ...favoritos].slice(0, MAX_FAVORITOS) };
}
export function anotarReciente(p, x, ahora) {
  return { version: 1, ...p, desde: p?.desde ?? ahora, recientes: [acceso(x), ...(p?.recientes ?? []).filter((r) => !mismo(r, x))].slice(0, MAX_RECIENTES) };
}
export const olvidar = (p, x) => ({ version: 1, ...p, favoritos: (p?.favoritos ?? []).filter((f) => !mismo(f, x)), recientes: (p?.recientes ?? []).filter((f) => !mismo(f, x)) });

const MES_MS = 30 * 24 * 3600 * 1000;
export const tocaRespaldo = (p, ahora) => !!p?.desde && ahora - Math.max(p.desde, p.respaldo ?? 0, p.pospuesto ?? 0) > MES_MS;

// Validación de lo que entra por un respaldo. Devuelve una copia limpia o null.
const texto = (s, max) => (typeof s === 'string' && s.trim() && s.length <= max ? s : null);
export const esId = (s) => typeof s === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(s);
const numeroOk = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e6;

export function limpiarAcceso(x) {
  return ['alimento', 'receta'].includes(x?.tipo) && esId(x.ref) && ['g', 'porcion'].includes(x.unidad) && cantidadValida(x.cantidad, x.unidad) ? acceso(x) : null;
}
export function limpiarItem(x, conComida = true) {
  const a = limpiarAcceso(x);
  if (!a || !esId(x.id) || !texto(x.nombre, 300) || typeof x.detalle !== 'string' || x.detalle.length > 100) return null;
  if (conComida && !Object.hasOwn(COMIDAS, x.comida)) return null;
  const b = {};
  for (const n of NUTRIENTES) {
    const v = x.base?.[n] ?? null;
    if (v === null ? OBLIGATORIOS.includes(n) : !numeroOk(v)) return null;
    b[n] = v;
  }
  return { id: x.id, ...(conComida ? { comida: x.comida } : {}), ...a, nombre: x.nombre, detalle: x.detalle, base: b, ...(conComida && esId(x.foto) ? { foto: x.foto } : {}) };
}
export function limpiarReceta(r) {
  if (!esId(r?.id) || !texto(r.nombre, 80) || !Array.isArray(r.items) || !r.items.length || r.items.length > 60) return null;
  if (!cantidadValida(r.porciones, 'porcion') || !(r.peso_final === null || cantidadValida(r.peso_final / 10, 'g'))) return null;
  const items = r.items.map((i) => limpiarItem(i, false));
  if (items.includes(null) || items.some((i) => i.tipo !== 'alimento' || i.unidad !== 'g')) return null;
  return { version: 1, id: r.id, nombre: r.nombre.trim(), items, porciones: r.porciones, peso_final: r.peso_final, guardada: numeroOkFecha(r.guardada) };
}
const numeroOkFecha = (n) => (Number.isFinite(n) && n > 0 ? n : 0);
const limpiarFoto = (f) => (esId(f?.id) && Object.hasOwn(COMIDAS, f.comida) && typeof f.img === 'string' && f.img.length <= 60000
  && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(f.img) ? { id: f.id, comida: f.comida, img: f.img } : null);
export function limpiarDia(d) {
  if (!esFecha(d?.id) || !Array.isArray(d.items) || d.items.length > 200) return null;
  const items = d.items.map((i) => limpiarItem(i));
  const fotos = d.fotos ?? [];
  if (!Array.isArray(fotos) || fotos.length > MAX_FOTOS) return null;
  const limpias = fotos.map(limpiarFoto);
  return items.includes(null) || limpias.includes(null) ? null : conDia(null, d.id, { items, fotos: limpias });
}
