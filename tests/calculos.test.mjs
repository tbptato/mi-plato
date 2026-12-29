import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../app/calculos.js';

const cerca = (real, esperado, tolerancia = 1, que = '') =>
  assert.ok(Math.abs(real - esperado) <= tolerancia, `${que} ${real} ≠ ${esperado} ± ${tolerancia}`);

const hombre = { sexo: 'hombre', peso: 80, altura: 180, edad: 30, dias: 4, minutos: 60, tipo: 'fuerza' };
const mujer = { sexo: 'mujer', peso: 60, altura: 165, edad: 30, dias: 3, minutos: 60, tipo: 'fuerza' };

test('basal, gasto y bajar 15%', () => {
  assert.equal(c.basalMifflin(hombre), 1780);
  const plan = c.calcularPlan(hombre, 'bajar');
  cerca(plan.gasto, 2759, 0.01);
  cerca(plan.kcal, 2345, 0.5);
  cerca(c.basalMifflin(mujer), 1320, 0.5);
  cerca(c.calcularPlan(mujer).gasto, 1815, 0.5);
});

test('conversión de porcentajes a gramos', () => {
  const m = c.macrosDesdePorcentajes(2345, { proteina: 25, hidratos: 45, grasa: 30 });
  assert.deepEqual([m.proteina, m.hidratos, m.grasa].map(Math.round), [147, 264, 78]);
});

for (const [dias, tipo, kcal, p, pp, h, ph, g, pg] of [
  [0, 'fuerza', 2136, 80, 15, 294, 55, 71, 30],
  [3, 'fuerza', 2448, 112, 18, 316, 52, 82, 30],
  [3, 'aerobico', 2448, 96, 16, 332, 54, 82, 30],
  [5, 'fuerza', 2759, 128, 19, 355, 51, 92, 30],
  [4, 'aerobico', 2759, 112, 16, 405, 59, 77, 25],
  [6, 'fuerza', 3070, 144, 19, 432, 56, 85, 25],
  [7, 'aerobico', 3070, 128, 17, 448, 58, 85, 25],
]) {
  test(`mantener: ${dias} días, ${tipo}`, () => {
    const r = c.calcularPlan({ ...hombre, dias, tipo });
    cerca(r.kcal, kcal);
    cerca(r.macros.proteina, p); cerca(r.macros.hidratos, h); cerca(r.macros.grasa, g);
    cerca(r.porcentajes.proteina, pp); cerca(r.porcentajes.hidratos, ph); cerca(r.porcentajes.grasa, pg);
  });
}

test('mixto promedia fuerza y aeróbico', () => {
  const m = c.tablaMacros('cuatro_cinco', 'mixto');
  cerca(m.proteinaKg, 1.5, 1e-9); cerca(m.grasa, 0.275, 1e-9);
});

test('duración: menos de 30 minutos baja un nivel', () => {
  assert.equal(c.nivelActividad(4, 29), 'tres');
  assert.equal(c.nivelActividad(4, 30), 'cuatro_cinco');
  assert.equal(c.nivelActividad(4, 120), 'cuatro_cinco');
  assert.equal(c.nivelActividad(1, 20), 'sedentario');
});

test('bajar suma 0.3 g/kg con tope de 2 g/kg', () => {
  cerca(c.calcularPlan(hombre, 'bajar').macros.proteina, 1.9 * 80, 0.01);
  cerca(c.calcularPlan({ ...hombre, dias: 6 }, 'bajar').macros.proteina, 160, 0.01);
});

test('el piso basal frena el déficit y se informa el porcentaje real', () => {
  const r = c.calcularPlan({ ...hombre, dias: 0 }, 'bajar', -0.2);
  assert.equal(r.kcal, 1780);
  assert.equal(r.frenadoPorPiso, true);
  cerca(r.ajusteReal * 100, -16.7, 0.05);
});

test('el ajuste no pasa los máximos ni cambia de signo', () => {
  cerca(c.calcularPlan(hombre, 'subir', 0.9).ajusteReal, 0.15, 1e-9);
  cerca(c.calcularPlan(hombre, 'bajar', -0.9).ajusteReal, -0.2, 1e-9);
  cerca(c.calcularPlan(hombre, 'bajar', 0.5).ajusteReal, 0, 1e-9);
});

test('límites de seguridad', () => {
  assert.equal(c.calcularPlan({ ...hombre, edad: 17 }).motivo, 'menor');
  for (const cond of c.SIN_OBJETIVO)
    assert.equal(c.calcularPlan({ ...hombre, condiciones: [cond] }).motivo, 'condicion');
  assert.equal(c.calcularPlan({ ...hombre, peso: 55 }, 'bajar').motivo, 'imc_bajo');
  assert.equal(c.calcularPlan({ ...hombre, peso: 55 }, 'subir').ok, true);
});

const agresivoH = { sexo: 'hombre', peso: 120, altura: 175, edad: 35, dias: 0, tipo: 'fuerza' };
const agresivoM = { sexo: 'mujer', peso: 100, altura: 160, edad: 40, dias: 0, tipo: 'fuerza' };

test('agresivo: casos obligatorios', () => {
  const h = c.calcularAgresivo(agresivoH);
  cerca(h.basal, 2124); cerca(h.gasto, 2549); cerca(h.kcal, 1911);
  cerca(h.macros.proteina, 123); cerca(h.macros.hidratos, 212); cerca(h.macros.grasa, 64);
  const m = c.calcularAgresivo(agresivoM);
  cerca(m.basal, 1639); cerca(m.gasto, 1967); cerca(m.kcal, 1475);
});

test('agresivo: requisitos', () => {
  assert.equal(c.calcularAgresivo({ ...agresivoH, peso: 29 * 1.75 ** 2 }).motivo, 'imc');
  assert.equal(c.calcularAgresivo({ ...agresivoH, edad: 17 }).motivo, 'menor');
  for (const cond of c.SIN_AGRESIVO)
    assert.equal(c.calcularAgresivo({ ...agresivoH, condiciones: [cond] }).motivo, 'condicion');
  assert.equal(
    c.calcularAgresivo({ sexo: 'mujer', peso: 70, altura: 150, edad: 60, dias: 0 }).motivo,
    'sin_diferencia');
});

test('agresivo: el déficit nunca pasa de 750 kcal', () => {
  const r = c.calcularAgresivo({ ...agresivoH, dias: 6 });
  cerca(r.gasto - r.kcal, 750, 0.001);
});

test('cinta: casos obligatorios', () => {
  const gh = c.grasaCinta({ sexo: 'hombre', altura: 180, cintura: 90, cuello: 39 });
  const mh = c.masaMagra(80, gh);
  cerca(gh, 19.1, 0.05); cerca(mh, 64.7, 0.05); cerca(c.ffmi(mh, 180), 20, 0.05);
  cerca(c.basalAjustado(1780, mh), 1774, 0.5);
  const gm = c.grasaCinta({ sexo: 'mujer', altura: 165, cintura: 75, cadera: 98, cuello: 33 });
  const mm = c.masaMagra(60, gm);
  cerca(gm, 28.4, 0.05); cerca(mm, 42.9, 0.05); cerca(c.ffmi(mm, 165), 15.8, 0.05);
  cerca(c.basalAjustado(1320.25, mm), 1309, 0.5);
});

test('cinta: rechaza medidas imposibles', () => {
  assert.equal(c.grasaCinta({ sexo: 'hombre', altura: 180, cintura: 38, cuello: 39 }), null);
  assert.equal(c.grasaCinta({ sexo: 'mujer', altura: 165, cintura: 75, cuello: 33 }), null);
});

test('el basal ajustado no se aleja más de 10% de Mifflin', () => {
  cerca(c.basalAjustado(1780, 20), 1602, 0.001);
  cerca(c.basalAjustado(1780, 150), 1958, 0.001);
});

test('la proteína no salta al cruzar IMC 25 ni 30', () => {
  const p = (i) => c.pesoProteina({ sexo: 'hombre', altura: 180, peso: i * 3.24 });
  cerca(p(24), 24 * 3.24, 0.001); cerca(p(25), 81, 0.001); cerca(p(40), 81, 0.001);
  for (let i = 20; i < 40; i += 0.1) cerca(p(i + 0.1), p(i), 0.5, `IMC ${i}`);
});

test('avisa los macros fuera del rango de referencia', () => {
  assert.deepEqual(c.fueraDeRango({ proteina: 40, hidratos: 35, grasa: 25 }), ['proteina', 'hidratos']);
  assert.deepEqual(c.fueraDeRango({ proteina: 20, hidratos: 50, grasa: 30 }), []);
});

test('barrido de perfiles: nunca hay resultados absurdos', () => {
  let casos = 0;
  for (const sexo of ['hombre', 'mujer'])
    for (const edad of [18, 40, 65, 90])
      for (const altura of [145, 165, 185, 205])
        for (const valorImc of [16, 18.5, 24, 27, 30, 36, 45])
          for (const dias of [0, 3, 5, 7])
            for (const tipo of ['fuerza', 'aerobico', 'mixto'])
              for (const grasa of [null, 12, 30, 45]) {
                const p = { sexo, edad, altura, peso: valorImc * (altura / 100) ** 2, dias, tipo, grasa };
                const planes = ['mantener', 'bajar', 'subir'].map((o) => c.calcularPlan(p, o));
                planes.push(c.calcularAgresivo(p));
                planes.forEach((r, i) => {
                  if (!r.ok) return;
                  casos++;
                  const { proteina, hidratos, grasa: g } = r.macros;
                  const donde = JSON.stringify({ ...p, i });
                  assert.ok(proteina > 0 && hidratos > 0 && g > 0, `macro no positivo ${donde}`);
                  cerca(proteina * 4 + hidratos * 4 + g * 9, r.kcal, 0.001, donde);
                  if (i < 3) assert.ok(r.kcal >= c.basalMifflin(p) - 0.001, `bajo el basal ${donde}`);
                  else assert.ok(r.kcal >= (sexo === 'hombre' ? 1500 : 1200), `bajo el piso ${donde}`);
                });
              }
  assert.ok(casos > 5000);
});
