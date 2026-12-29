// Piezas de pantalla compartidas.
export const $ = (id) => document.getElementById(id);
export const nuevo = (etiqueta, texto = '', props = {}) =>
  Object.assign(document.createElement(etiqueta), { textContent: texto }, props);
export const numero = (n) => (Math.round(n) + 0).toLocaleString('es-AR');
export const NOMBRES = { proteina: 'Proteína', hidratos: 'Hidratos', grasa: 'Grasa' };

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
    ? `conic-gradient(var(--proteina) 0 ${a}%, var(--hidratos) 0 ${b}%, var(--grasa) 0)` : '';
  $('centro').textContent = centro;
  $('unidad').textContent = unidad;
}
