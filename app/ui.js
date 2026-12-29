// Piezas de pantalla compartidas.
export const $ = (id) => document.getElementById(id);
export const nuevo = (etiqueta, texto = '', props = {}) =>
  Object.assign(document.createElement(etiqueta), { textContent: texto }, props);
export const numero = (n) => (Math.round(n) + 0).toLocaleString('es-AR');
export const NOMBRES = { proteina: 'Proteína', hidratos: 'Hidratos', grasa: 'Grasa' };

const FILAS = [['proteina_g', 'Proteína'], ['hidratos_g', 'Hidratos'], ['grasa_g', 'Grasa'], ['fibra_g', 'Fibra'], ['alcohol_g', 'Alcohol'], ['sodio_mg', 'Sodio']];
const decimal = (n) => n.toLocaleString('es-AR', { maximumFractionDigits: n < 10 ? 1 : 0 });
export const filasNutrientes = (v) => FILAS.filter(([n]) => n !== 'alcohol_g' || v[n]).map(([n, nombre]) => {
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

export function pintarPlato(pct, centro = '', unidad = '') {
  const a = pct?.proteina ?? 0, b = a + (pct?.hidratos ?? 0);
  $('plato').style.background = pct
    ? `conic-gradient(var(--proteina) 0 ${a}%, var(--hidratos) 0 ${b}%, var(--grasa) 0 ${b + (pct?.grasa ?? 0)}%, #efe7d8 0)` : '';
  $('centro').textContent = centro;
  $('unidad').textContent = unidad;
}
