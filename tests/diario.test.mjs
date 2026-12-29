import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../app/diario.js';
import * as R from '../app/respaldo.js';
import { crearCambios } from '../app/almacen.js';

const lista = JSON.parse(readFileSync(new URL('../app/alimentos.json', import.meta.url), 'utf8'));
const uno = (n) => lista.find((a) => a.nombre === n);
const item = (n, g, id = 'a1', comida = 'almuerzo') => ({ id, comida, ...D.deAlimento(uno(n), g) });
const receta = (extra = {}) => ({ version: 1, id: 'r1', nombre: 'Puré', porciones: 4, peso_final: null, guardada: 5,
  items: [{ id: 'i1', ...D.deAlimento(uno('Papa, cruda'), 1000) }, { id: 'i2', ...D.deAlimento(uno('Manteca'), 50) }], ...extra });
const cerca = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test('suma el día con los valores de la tabla', () => {
  const t = D.sumar([item('Papa, hervida', 200), item('Banana', 150)]);
  cerca(t.kcal, 81 * 2 + 92 * 1.5);
  cerca(t.proteina_g, 1.7 * 2 + 1.2 * 1.5);
  assert.equal(D.sumar([]).kcal, 0);
});

test('un dato que falta no se suma como cero', () => {
  const t = D.sumar([item('Salmón blanco, crudo', 100), item('Banana', 100)]);
  assert.equal(t.sodio_mg, null);
  cerca(t.kcal, 114 + 92);
});

test('agregar dos veces el mismo registro no lo duplica; quitar no toca el resto', () => {
  let d = D.ponerItem(null, '2026-12-29', item('Banana', 100, 'a'));
  d = D.ponerItem(d, '2026-12-29', item('Banana', 120, 'a'));
  d = D.ponerItem(d, '2026-12-29', item('Papa, hervida', 100, 'b'));
  assert.deepEqual(d.items.map((i) => [i.id, i.cantidad]), [['a', 120], ['b', 100]]);
  assert.deepEqual(D.quitarItem(d, '2026-12-29', 'a').items.map((i) => i.id), ['b']);
});

test('receta: por porción siempre, por gramos solo con el peso final', () => {
  const kcal = uno('Papa, cruda').kcal * 10 + uno('Manteca').kcal / 2;
  cerca(D.porPorcion(receta()).kcal, kcal / 4);
  assert.equal(D.por100(receta()), null);
  cerca(D.por100(receta({ peso_final: 900 })).kcal, kcal / 9);
  cerca(D.valores(D.deReceta(receta({ peso_final: 900 }), 225, 'g')).kcal, D.valores(D.deReceta(receta(), 1, 'porcion')).kcal);
});

test('cambiar una receta no cambia lo ya registrado', () => {
  const r = receta(), registrado = D.deReceta(r, 1, 'porcion'), antes = D.valores(registrado).kcal;
  r.items[0].cantidad = 1; r.porciones = 1;
  assert.equal(D.valores(registrado).kcal, antes);
});

test('fechas locales: meses, años, bisiestos y cambio de hora', () => {
  assert.equal(D.moverFecha('2026-12-31', 1), '2027-01-01');
  assert.equal(D.moverFecha('2028-03-01', -1), '2028-02-29');
  let f = '2026-01-01';
  for (let i = 0; i < 730; i++) { const s = D.moverFecha(f, 1); assert.ok(s > f); assert.equal(D.moverFecha(s, -1), f); f = s; }
  assert.equal(D.fechaDe(new Date(2026, 11, 29, 23, 59)), '2026-12-29');
  for (const mala of ['2026-02-30', '2026-13-01', '29/12/2026', null, '../perfil']) assert.equal(D.esFecha(mala), false);
});

test('favoritos y recientes', () => {
  const x = D.deAlimento(uno('Banana'), 100), y = D.deAlimento(uno('Pera'), 100);
  let p = D.alternarFavorito(null, x);
  assert.ok(D.esFavorito(p, x));
  assert.ok(!D.esFavorito(D.alternarFavorito(p, x), x));
  p = D.anotarReciente(D.anotarReciente(D.anotarReciente(p, x, 1), y, 2), { ...x, cantidad: 80 }, 3);
  assert.deepEqual(p.recientes.map((r) => [r.ref, r.cantidad]), [[x.ref, 80], [y.ref, 100]]);
  assert.equal(p.desde, 1);
  assert.ok(D.esFavorito(p, x));
  for (const a of lista.slice(0, 40)) p = D.anotarReciente(p, D.deAlimento(a, 1), 4);
  assert.equal(p.recientes.length, 12);
});

test('recuerda el respaldo una vez por mes', () => {
  const dia = 864e5;
  assert.equal(D.tocaRespaldo(null, 99 * dia), false);
  assert.equal(D.tocaRespaldo({ desde: dia }, 20 * dia), false);
  assert.equal(D.tocaRespaldo({ desde: dia }, 32 * dia), true);
  assert.equal(D.tocaRespaldo({ desde: dia, respaldo: 30 * dia }, 32 * dia), false);
  assert.equal(D.tocaRespaldo({ desde: dia, pospuesto: 32 * dia }, 63 * dia), true);
});

const perfil = { version: 2, sexo: 'mujer', edad: 30, peso: 60, altura: 165, dias: 3, minutos: 60, tipo: 'mixto', objetivo: 'bajar', ajuste: -0.15, condiciones: ['tca'], reparto: { perfil: 'personalizado', pct: { proteina: 25, hidratos: 45, grasa: 30 } } };
const todo = () => ({ perfil, preferencias: D.alternarFavorito(null, item('Banana', 100)), recetas: [receta()],
  dias: [D.ponerItem(null, '2026-12-29', item('Banana', 100)), D.ponerItem(null, '2026-12-30', { id: 'z', comida: 'cena', ...D.deReceta(receta(), 1.5, 'porcion') })] });

test('exportar e importar devuelve lo mismo', () => {
  const o = todo(), r = R.leerRespaldo(JSON.stringify(R.armarRespaldo(o, 0)));
  assert.deepEqual(r, { perfil, favoritos: o.preferencias.favoritos, dias: o.dias, recetas: o.recetas });
});

test('rechaza archivos ajenos, dañados o con datos imposibles', () => {
  const con = (f) => { const r = JSON.parse(JSON.stringify(R.armarRespaldo(todo(), 0))); f(r); return JSON.stringify(r); };
  assert.throws(() => R.leerRespaldo('hola'), /no_json/);
  for (const x of ['null', '[]', '{}']) assert.throws(() => R.leerRespaldo(x), /otro_archivo/);
  assert.throws(() => R.leerRespaldo(con((r) => { r.version = 2; })), /version/);
  for (const f of [
    (r) => { r.dias[0].id = '../perfil'; }, (r) => { r.dias[0].items[0].id = 'a/b'; }, (r) => { r.dias[0].items[0].cantidad = -5; },
    (r) => { r.dias[0].items[0].base.kcal = null; }, (r) => { r.dias[0].items[0].base.kcal = '92'; }, (r) => { r.dias[0].items[0].comida = 'constructor'; },
    (r) => { r.recetas[0].items = []; }, (r) => { r.recetas[0].porciones = 0; }, (r) => { r.perfil.edad = 15; }, (r) => { r.perfil.ajuste = -0.5; },
    (r) => { r.perfil.condiciones = ['otra']; }, (r) => { delete r.dias; }, (r) => { r.favoritos = [{}]; },
  ]) assert.throws(() => R.leerRespaldo(con(f)), /danado/);
});

test('importar suma lo que falta y respeta lo actual', () => {
  const actual = D.ponerItem(null, '2026-12-29', item('Banana', 80, 'a'));
  const viejo = D.ponerItem(D.ponerItem(null, '2026-12-29', item('Banana', 100, 'a')), '2026-12-29', item('Pera', 100, 'b'));
  const r = R.combinarDia(actual, viejo);
  assert.deepEqual(r.items.map((i) => [i.id, i.cantidad]), [['a', 80], ['b', 100]]);
  assert.deepEqual(R.combinarDia(r, viejo), r);
  assert.equal(R.combinarReceta(receta({ guardada: 9 }), receta()).guardada, 9);
  assert.equal(R.combinarReceta(null, receta()).id, 'r1');
});

test('los cambios van en orden, sobre lo último guardado, y un error no traba los siguientes', async () => {
  const m = new Map(); let fallar = false;
  const cambiar = crearCambios({ leer: async (c, i) => { await new Promise((r) => setTimeout(r, 2)); return m.get(c + i) ?? null; },
    guardar: async (c, i, v) => { if (fallar) { fallar = false; throw new Error('x'); } m.set(c + i, v); }, borrar: async (c, i) => { m.delete(c + i); } });
  const poner = (id) => cambiar('dias', 'd', (d) => D.ponerItem(d, '2026-12-29', item('Banana', 1, id)));
  await Promise.all(['a', 'b', 'c'].map(poner));
  fallar = true;
  await assert.rejects(poner('d'));
  await poner('e');
  assert.deepEqual(m.get('diasd').items.map((i) => i.id), ['a', 'b', 'c', 'e']);
  await cambiar('dias', 'd', () => null);
  assert.equal(m.size, 0);
});

test('las fotos se conservan al cambiar comidas, en el respaldo y al combinar', async () => {
  const d = await import('../app/diario.js'), r = await import('../app/respaldo.js');
  const f = '2026-12-29', foto = { id: 'f1', comida: 'cena', img: 'data:image/jpeg;base64,AAAA' };
  const base = { kcal: 100, proteina_g: 1, hidratos_g: 1, grasa_g: 1, fibra_g: null, sodio_mg: null, alcohol_g: null };
  const item = { id: 'i1', comida: 'cena', tipo: 'alimento', ref: 'x', nombre: 'Papa', detalle: 'Cocido', unidad: 'g', cantidad: 100, base, foto: 'f1' };
  let dia = d.ponerFoto(null, f, foto);
  dia = d.sumarDeFoto(d.sumarDeFoto(dia, f, 'f1', [item]), f, 'f1', [item]);
  assert.equal(dia.items.length, 1);
  assert.deepEqual(d.quitarItem(dia, f, 'i1').fotos, [foto]);
  assert.deepEqual(d.limpiarDia(dia), dia);
  assert.equal(d.limpiarDia({ ...dia, fotos: [{ ...foto, img: 'https://x.com/a.jpg' }] }), null);
  assert.deepEqual(r.combinarDia(dia, dia), dia);
  assert.deepEqual(r.combinarDia(null, dia), dia);
  assert.deepEqual(d.quitarFoto(dia, f, 'f1', true), { version: 1, id: f, items: [] });
  assert.equal(d.quitarFoto(dia, f, 'f1', false).items.length, 1);
  assert.deepEqual(d.sumarDeFoto({ version: 1, id: f, items: [] }, f, 'f1', [item]).items, []);
});
