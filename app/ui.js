// Piezas de pantalla compartidas.
export const $ = (id) => document.getElementById(id);
export const nuevo = (etiqueta, texto = '', props = {}) =>
  Object.assign(document.createElement(etiqueta), { textContent: texto }, props);
export const numero = (n) => (Math.round(n) + 0).toLocaleString('es-AR');
export const NOMBRES = { proteina: 'Proteína', hidratos: 'Hidratos', grasa: 'Grasa' };

const FILAS = [['proteina_g', 'Proteína'], ['hidratos_g', 'Hidratos'], ['grasa_g', 'Grasa'], ['fibra_g', 'Fibra'], ['alcohol_g', 'Alcohol'], ['sodio_mg', 'Sodio']];
const decimal = (n) => n.toLocaleString('es-AR', { maximumFractionDigits: n < 10 ? 1 : 0 });
export const dato = (n) => (n === null || n === undefined ? 's/d' : numero(n));
const EN_CAJAS = ['proteina_g', 'hidratos_g', 'grasa_g'];
// `sinCajas`: los macros ya se muestran arriba, en las cajas.
export const filasNutrientes = (v, sinCajas = false) => FILAS.filter(([n]) => (n !== 'alcohol_g' || v[n]) && !(sinCajas && EN_CAJAS.includes(n))).map(([n, nombre]) => {
  const tr = nuevo('tr');
  tr.append(nuevo('th', nombre, { scope: 'row' }), nuevo('td', v[n] === null ? 'sin dato' : `${decimal(v[n])} ${n.endsWith('mg') ? 'mg' : 'g'}`));
  return tr;
});

export const MOTIVOS = {
  menor: 'Esta app es solo para mayores de 18 años.',
  condicion: 'Por lo que marcaste, no calculamos un objetivo. Consultalo con un profesional de la salud.',
  imc_bajo: 'Con tu peso y altura actuales no ofrecemos bajar. Podés elegir mantener o subir.',
};

export function encabezado(titulo, frase, nota = '') {
  $('titulo').textContent = titulo;
  $('frase').textContent = frase;
  $('nota').textContent = nota;
}

export function pintarAnillo(destino, pct) {
  const a = pct?.proteina ?? 0, b = a + (pct?.hidratos ?? 0);
  destino.style.background = pct
    ? `conic-gradient(var(--proteina) 0 ${a}%, var(--hidratos) 0 ${b}%, var(--grasa) 0 ${b + (pct?.grasa ?? 0)}%, var(--vacio) 0)` : '';
}

export function pintarPlato(pct, centro = '', unidad = '') {
  pintarAnillo($('plato'), pct);
  $('centro').textContent = centro;
  $('unidad').textContent = unidad;
}

const POR_G = { grasa: 9, hidratos: 4, proteina: 4 };
// Resumen de un alimento o receta: cuatro cajas y de dónde salen las calorías.
export function pintarResumen(destino, v, metaKcal = 0) {
  if (!v) return destino.replaceChildren();
  const cajas = nuevo('div', '', { className: 'cajas' });
  cajas.append(...[['Calorías', dato(v.kcal)], ...Object.keys(POR_G).map((m) => [NOMBRES[m], v[`${m}_g`] === null ? 's/d' : `${decimal(v[`${m}_g`])} g`])].map(([n, x]) => {
    const d = nuevo('div');
    d.append(nuevo('span', n), nuevo('b', x));
    return d;
  }));
  destino.replaceChildren(cajas);
  const partes = Object.entries(POR_G).map(([m, k]) => [m, v[`${m}_g`] === null ? NaN : v[`${m}_g`] * k]);
  const total = partes.reduce((s, [, x]) => s + x, 0);
  if (!(total > 0)) return;
  const pct = Object.fromEntries(partes.map(([m, x]) => [m, (x / total) * 100]));
  const fila = nuevo('div', '', { className: 'desglose' }), anillo = nuevo('div', '', { className: 'anillo', ariaHidden: 'true' }), lista = nuevo('ul');
  pintarAnillo(anillo, pct);
  lista.append(...Object.keys(POR_G).map((m) => {
    const li = nuevo('li', `${NOMBRES[m]} ${numero(pct[m])}%`);
    li.style.setProperty('--color', `var(--${m})`);
    return li;
  }));
  if (metaKcal && v.kcal !== null) lista.append(nuevo('li', `${numero((v.kcal / metaKcal) * 100)}% de tu objetivo diario`, { className: 'meta' }));
  fila.append(anillo, lista);
  destino.append(fila);
}
