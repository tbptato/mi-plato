import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPlan } from '../app/calculos.js';
import { MACROS, MAS_PROTEINA, conReparto, migrar, mover, planDe, puedeMover, redondear100 } from '../app/reparto.js';

const suma = (p) => MACROS.reduce((s, m) => s + p[m], 0);
const base = { proteina: 25, hidratos: 45, grasa: 30 };
const persona = { sexo: 'hombre', peso: 80, altura: 180, edad: 30, dias: 4, minutos: 60, tipo: 'fuerza', condiciones: [], objetivo: 'bajar' };

test('redondea sin perder el 100', () => {
  assert.deepEqual(redondear100({ proteina: 33.4, hidratos: 33.3, grasa: 33.3 }), { proteina: 34, hidratos: 33, grasa: 33 });
  assert.equal(suma(redondear100(calcularPlan(persona, 'bajar').porcentajes)), 100);
});

test('al mover uno, los otros dos se ajustan en proporción', () => {
  assert.deepEqual(mover(base, 'proteina', 40), { proteina: 40, hidratos: 36, grasa: 24 });
});

test('respeta los bloqueados', () => {
  assert.deepEqual(mover(base, 'proteina', 35, ['grasa']), { proteina: 35, hidratos: 35, grasa: 30 });
  assert.deepEqual(mover(base, 'proteina', 95, ['grasa']), { proteina: 70, hidratos: 0, grasa: 30 });
  assert.equal(mover(base, 'grasa', 50, ['grasa']), base);
  assert.equal(mover(base, 'proteina', 50, ['hidratos', 'grasa']), base);
  assert.equal(puedeMover('proteina', ['hidratos', 'grasa']), false);
});

test('se recupera cuando los otros dos quedaron en cero', () => {
  const todo = mover(base, 'grasa', 100);
  assert.deepEqual(todo, { proteina: 0, hidratos: 0, grasa: 100 });
  assert.deepEqual(mover(todo, 'grasa', 40), { proteina: 30, hidratos: 30, grasa: 40 });
});

test('barrido: siempre enteros, de 0 a 100, que suman 100', () => {
  for (let p = 0; p <= 100; p += 5) for (let h = 0; h <= 100 - p; h += 5)
    for (const macro of MACROS) for (let v = -5; v <= 105; v += 5)
      for (const bloqueados of [[], ['proteina'], ['hidratos'], ['grasa']]) {
        const antes = { proteina: p, hidratos: h, grasa: 100 - p - h };
        const r = mover(antes, macro, v, bloqueados);
        assert.equal(suma(r), 100);
        for (const m of MACROS) assert.ok(Number.isInteger(r[m]) && r[m] >= 0 && r[m] <= 100);
        for (const m of bloqueados) assert.equal(r[m], antes[m]);
      }
});

test('migra el perfil de la versión 1 sin perder datos', () => {
  const m = migrar({ version: 1, ...persona });
  assert.deepEqual(m, { ...persona, version: 2, reparto: { perfil: 'recomendado' } });
  assert.deepEqual(planDe(m), calcularPlan(persona, 'bajar'));
  assert.equal(migrar(null), null);
});

test('descarta repartos dañados y conserva los válidos', () => {
  for (const pct of [undefined, { proteina: 50, hidratos: 50, grasa: 50 }, { proteina: 'x', hidratos: 50, grasa: 50 }])
    assert.equal(migrar({ ...persona, reparto: { perfil: 'personalizado', pct } }).reparto.perfil, 'recomendado');
  assert.deepEqual(migrar({ ...persona, reparto: { perfil: 'personalizado', pct: base } }).reparto.pct, base);
});

test('el reparto cambia los gramos pero no las kcal', () => {
  const plan = calcularPlan(persona, 'bajar');
  const r = conReparto(plan, { perfil: 'mas_proteina', pct: MAS_PROTEINA });
  assert.equal(r.kcal, plan.kcal);
  assert.ok(Math.abs(r.macros.proteina * 4 + r.macros.hidratos * 4 + r.macros.grasa * 9 - plan.kcal) < 0.001);
});

test('sin objetivo por salud, el reparto no lo habilita', () => {
  assert.equal(planDe({ ...persona, condiciones: ['renal'], reparto: { perfil: 'mas_proteina', pct: MAS_PROTEINA } }).ok, false);
});
