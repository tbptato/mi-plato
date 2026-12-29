import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { armar, clasificar, leerCsv } from '../scripts/armar_alimentos.mjs';
import { agrupar, alternativas, avisos, buscar, porGramos } from '../app/alimentos.js';

const leer = (r) => readFileSync(new URL(r, import.meta.url), 'utf8');
const csv = leer('../data/sara2.csv'), lista = JSON.parse(leer('../app/alimentos.json')), familias = agrupar(lista);
const uno = (nombre) => lista.find((a) => a.nombre === nombre) ?? assert.fail(`falta ${nombre}`);
const primeros = (q, n = 5) => buscar(familias, q).slice(0, n).map((f) => f.nombre);

test('la base de la app sale del CSV sin cambios a mano', () => assert.deepEqual(armar(csv), lista));

test('están todas las filas, con ids únicos y sin suplementos', () => {
  assert.equal(leerCsv(csv).length, 930);
  assert.equal(lista.length, 906);
  assert.equal(new Set(lista.map((a) => a.id)).size, 906);
  assert.ok(!lista.some((a) => /herbalife/i.test(a.nombre)));
});

// Leídos a mano en la imagen del PDF: kcal, proteína, grasa, hidratos.
test('valores contra el PDF', () => {
  for (const [nombre, ...v] of [
    ['Cebolla, cruda', 36, 1.1, 0.1, 7.6], ['Banana', 92, 1.2, 0.2, 20.4], ['Durazno orejón', 234, 3.6, 0.8, 53.1],
    ['Choclo, hervido', 100, 3.1, 0.7, 20.2], ['Cous Cous, crudo', 347, 12.8, 0.6, 72.4], ['Fideos de arroz, SIN TACC, hervidos', 65, 1.2, 0.4, 14.1],
    ['Alfajor de dulce de leche', 381, 6.6, 8.9, 68.5], ['Cacao amargo', 285, 19.6, 13.7, 20.9], ['Mayonesa', 391, 0.6, 40, 7.1],
    ['Vizcacha, cruda', 160, 23.9, 3.7, 7.7], ['Vacuno, cortes semigrasos, PROMEDIO, horno/parrilla', 225, 28.2, 12.5, 0],
  ]) { const a = uno(nombre); assert.deepEqual([a.kcal, a.proteina_g, a.grasa_g, a.hidratos_g], v, nombre); }
  assert.equal(uno('Chorizo seco').sodio_mg, 1890);
  assert.equal(uno('Merluza, cruda').sodio_mg, 91);
});

test('un dato que falta es null y sigue siendo null al calcular', () => {
  const a = uno('Salmón blanco, crudo');
  assert.equal(a.sodio_mg, null);
  assert.equal(porGramos(a, 200).sodio_mg, null);
});

test('las kcal cierran salvo en las filas marcadas', () => {
  for (const a of lista.filter((x) => x.verificado)) {
    const c = 4 * a.proteina_g + 4 * a.hidratos_g + 9 * a.grasa_g + 7 * a.alcohol_g;
    assert.ok(Math.abs(c - a.kcal) <= Math.max(5, 0.15 * a.kcal), a.nombre);
  }
  assert.equal(lista.filter((a) => !a.verificado).length, 8);
});

test('crudo y cocido salen del nombre', () => {
  for (const [nombre, estado, metodo] of [
    ['Papa, cruda', 'crudo', ''], ['Jamón crudo', 'listo', ''], ['Jamón cocido', 'listo', ''],
    ['Capelettis / capelettinis deshidratados, envasados, hervidos', 'cocido', 'hervido'],
    ['Chinchulines, tripa gorda (horno/ parrilla)', 'cocido', 'al horno o a la parrilla'],
    ['Hígado (rehogado/plancha)', 'cocido', 'rehogado o a la plancha'], ['Mollejas, a la parrilla', 'cocido', 'a la parrilla'],
    ['Leche entera en polvo, sin fortificación', 'seco', ''], ['Merluza', 'sin_especificar', ''],
    ['Pan para panchos o hamburguesas, envasado', 'listo', ''], ['Gelatina light, preparada a partir de polvo', 'listo', ''],
  ]) { const c = clasificar(nombre); assert.deepEqual([c.estado, c.metodo], [estado, metodo], nombre); }
  for (const a of lista) {
    if (/(hervid|rehogad)[oa]s?\)?$/i.test(a.nombre)) assert.equal(a.estado, 'cocido', a.nombre);
    if (/, crud[oa]s?$/i.test(a.nombre)) assert.equal(a.estado, 'crudo', a.nombre);
  }
});

test('las versiones de un alimento quedan juntas', () => {
  const papa = familias.find((f) => f.nombre === 'Papa');
  assert.deepEqual(papa.versiones.map((a) => a.estado), ['crudo', 'cocido']);
  assert.equal(familias.find((f) => /semigrasos/.test(f.nombre)).versiones.length, 3);
  assert.equal(familias.reduce((s, f) => s + f.versiones.length, 0), 906);
});

test('busca sin tildes, en plural y con otros nombres', () => {
  assert.equal(primeros('papas')[0], 'Papa');
  assert.equal(primeros('brocoli')[0], 'Brócoli');
  assert.equal(primeros('BATATA')[0], 'Batata');
  assert.ok(primeros('arroz').includes('Arroz blanco'));
  assert.ok(primeros('huevos').includes('Huevo de gallina, entero'));
  assert.ok(primeros('aguacate').includes('Palta'));
  assert.ok(primeros('peceto')[0].startsWith('Vacuno, cortes magros'));
  assert.ok(primeros('pechuga de pollo')[0].startsWith('Pollo, pechuga'));
  assert.ok(primeros('limones').includes('Limón'));
  assert.ok(primeros('coca')[0].startsWith('Gaseosa'));
  assert.ok(!/fórmula|materna/i.test(primeros('leche').join()));
  assert.deepEqual(buscar(familias, ''), []);
  assert.deepEqual(buscar(familias, '¿?'), []);
  assert.deepEqual(buscar(familias, 'xilofón'), []);
});

test('calcula por gramos y rechaza cantidades inválidas', () => {
  assert.equal(porGramos(uno('Papa, hervida'), 250).kcal, 202.5);
  for (const g of [0, -5, NaN]) assert.equal(porGramos(uno('Papa, hervida'), g), null);
});

test('avisa cuando falta crudo o cocido', () => {
  const f = (n) => familias.find((x) => x.nombre === n);
  const ver = (n) => avisos(f(n), f(n).versiones[0]);
  assert.deepEqual(ver('Lenguado'), ['crudo_solo']);
  assert.deepEqual(ver('Papa'), []);
  assert.deepEqual(avisos(f('Papa'), f('Papa').versiones[1]), ['aceite']);
  assert.deepEqual(ver('Mayonesa light'), ['no_cierra']);
  assert.ok(alternativas(familias, f('Pollo, pechuga sin piel')).length === 0);
  for (const x of familias) for (const o of alternativas(familias, x)) assert.ok(o.versiones.some((a) => a.estado === 'cocido'));
});
