import test from 'node:test';
import assert from 'node:assert/strict';
import { candidatos, resolver, validarAnalisis } from '../app/foto.js';

const arroz = { n: 1, nombre: 'arroz', estado: 'cocido', min: 100, probable: 150, max: 200, confianza: 'media' };

test('acepta una respuesta correcta y un plato vacío', () => {
  assert.deepEqual(validarAnalisis({ alimentos: [arroz], dudas: ['¿Aceite?'] }), { alimentos: [arroz], dudas: ['¿Aceite?'] });
  assert.deepEqual(validarAnalisis({ alimentos: [] }), { alimentos: [], dudas: [] });
});
test('descarta gramos imposibles y normaliza valores desconocidos', () => {
  const r = validarAnalisis({ alimentos: [arroz, { ...arroz, min: 300 }, { ...arroz, max: 'x' }, { ...arroz, estado: '?', confianza: 9 }] });
  assert.equal(r.alimentos.length, 2);
  assert.equal(r.alimentos[1].estado, 'sin_especificar');
  assert.equal(r.alimentos[1].confianza, 'baja');
});
test('rechaza respuestas sin forma válida', () => {
  for (const malo of [null, {}, { alimentos: 'x' }, { alimentos: [{ nombre: 'x' }] }])
    assert.throws(() => validarAnalisis(malo), { code: 'invalid_json' });
});

test('une lo reconocido con la tabla y no fuerza lo que no corresponde', () => {
  const lista = [{ id: 'a', nombre: 'Arroz, crudo', estado: 'crudo' }, { id: 'b', nombre: 'Arroz, hervido', estado: 'cocido' }];
  const alimentos = [arroz, { ...arroz, n: 0, nombre: 'crudo mal elegido' }, { ...arroz, n: null, nombre: 'sin registro' }, { ...arroz, n: 99, nombre: 'fuera de lista' }];
  const r = resolver({ alimentos, dudas: [] }, lista);
  assert.deepEqual(r.encontrados, [{ alimento: lista[1], gramos: 150 }]);
  assert.deepEqual(r.faltan, ['crudo mal elegido', 'sin registro', 'fuera de lista']);
});
test('la lista para Claude no incluye polvos ni alimentos para bebés', () => {
  const l = [{ nombre: 'Papa, hervida', estado: 'cocido' }, { nombre: 'Puré en polvo', estado: 'seco' }, { nombre: 'Fórmula láctea', estado: 'listo' }];
  assert.deepEqual(candidatos(l), [l[0]]);
});
