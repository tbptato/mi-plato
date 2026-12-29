import test from 'node:test';
import assert from 'node:assert/strict';
import { validarAnalisis } from '../app/foto.js';

const arroz = { nombre: 'arroz', estado: 'cocido', metodo: 'hervido', min: 100, probable: 150, max: 200, confianza: 'media' };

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
