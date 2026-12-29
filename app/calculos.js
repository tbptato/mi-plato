// Cálculos de Mi Plato. Funciones puras: no tocan la pantalla ni guardan datos.
// Los resultados salen sin redondear; el redondeo es cosa de la interfaz.

export const NIVELES = ['sedentario', 'tres', 'cuatro_cinco', 'seis'];
export const FACTOR = { sedentario: 1.2, tres: 1.375, cuatro_cinco: 1.55, seis: 1.725 };

// Proteína en g/kg y grasa como fracción de las kcal.
const TABLA = {
  tres: { fuerza: [1.4, 0.3], aerobico: [1.2, 0.3] },
  cuatro_cinco: { fuerza: [1.6, 0.3], aerobico: [1.4, 0.25] },
  seis: { fuerza: [1.8, 0.25], aerobico: [1.6, 0.25] },
};

// [ajuste por defecto, ajuste máximo]
export const AJUSTE = { mantener: [0, 0], bajar: [-0.15, -0.2], subir: [0.1, 0.15] };

export const AMDR = { proteina: [10, 35], hidratos: [45, 65], grasa: [20, 35] };

export const SIN_OBJETIVO = ['embarazo', 'lactancia', 'diabetes', 'renal', 'tca'];
export const SIN_AGRESIVO = [
  ...SIN_OBJETIVO, 'biliares', 'gota', 'cardiaca', 'hepatica',
  'medicacion_diabetes', 'medicacion_presion', 'anticoagulantes',
];

const limitar = (n, min, max) => Math.min(Math.max(n, min), max);

export const imc = (peso, altura) => peso / (altura / 100) ** 2;

export function basalMifflin({ sexo, peso, altura, edad }) {
  return 10 * peso + 6.25 * altura - 5 * edad + (sexo === 'hombre' ? 5 : -161);
}

export function nivelActividad(dias, minutos = 60) {
  const i = dias <= 2 ? 0 : dias === 3 ? 1 : dias <= 5 ? 2 : 3;
  return NIVELES[minutos < 30 ? Math.max(i - 1, 0) : i];
}

export function tablaMacros(nivel, tipo) {
  if (nivel === 'sedentario') return { proteinaKg: 1, grasa: 0.3 };
  const { fuerza, aerobico } = TABLA[nivel];
  const [proteinaKg, grasa] =
    tipo === 'fuerza' ? fuerza
    : tipo === 'aerobico' ? aerobico
    : [(fuerza[0] + aerobico[0]) / 2, (fuerza[1] + aerobico[1]) / 2];
  return { proteinaKg, grasa };
}

// Porcentaje de grasa por cinta (US Navy), en cm. null si las medidas no son posibles.
export function grasaCinta({ sexo, altura, cintura, cuello, cadera }) {
  const contorno = sexo === 'hombre' ? cintura - cuello : cintura + cadera - cuello;
  if (!(contorno > 0) || !(cintura > cuello)) return null;
  const L = Math.log10;
  const densidad = sexo === 'hombre'
    ? 1.0324 - 0.19077 * L(contorno) + 0.15456 * L(altura)
    : 1.29579 - 0.35004 * L(contorno) + 0.221 * L(altura);
  const grasa = 495 / densidad - 450;
  return grasa >= 3 && grasa <= 60 ? grasa : null;
}

export const masaMagra = (peso, grasa) => peso * (1 - grasa / 100);
export const ffmi = (magra, altura) => magra / (altura / 100) ** 2;

// Promedio de Mifflin y Katch-McArdle, sin alejarse más de 10% de Mifflin.
export function basalAjustado(mifflin, magra) {
  return limitar((mifflin + 370 + 21.6 * magra) / 2, mifflin * 0.9, mifflin * 1.1);
}

// Peso que se usa para la proteína. Con medición manda la masa magra; sin ella,
// entre IMC 25 y 30 pasa gradualmente del peso real al de un IMC de 25.
export function pesoProteina({ sexo, peso, altura }, magra = null) {
  if (magra !== null) return Math.min(peso, magra / (sexo === 'hombre' ? 0.8 : 0.72));
  const valor = imc(peso, altura);
  const t = limitar((valor - 25) / 5, 0, 1);
  return (valor * (1 - t) + 25 * t) * (altura / 100) ** 2;
}

export function macrosDesdePorcentajes(kcal, { proteina, hidratos, grasa }) {
  return {
    proteina: (kcal * proteina) / 400,
    hidratos: (kcal * hidratos) / 400,
    grasa: (kcal * grasa) / 900,
  };
}

export function porcentajes({ proteina, hidratos, grasa }) {
  const kcal = proteina * 4 + hidratos * 4 + grasa * 9;
  return {
    proteina: (proteina * 400) / kcal,
    hidratos: (hidratos * 400) / kcal,
    grasa: (grasa * 900) / kcal,
  };
}

export function fueraDeRango(pct) {
  return Object.keys(AMDR).filter((m) => pct[m] < AMDR[m][0] || pct[m] > AMDR[m][1]);
}

function repartir(kcal, proteina, fraccionGrasa) {
  const grasa = (kcal * fraccionGrasa) / 9;
  return { proteina, grasa, hidratos: (kcal - proteina * 4 - grasa * 9) / 4 };
}

function base(persona) {
  const mifflin = basalMifflin(persona);
  const magra = persona.grasa == null ? null : masaMagra(persona.peso, persona.grasa);
  const basal = magra === null ? mifflin : basalAjustado(mifflin, magra);
  const nivel = nivelActividad(persona.dias, persona.minutos);
  return { mifflin, magra, basal, nivel, gasto: basal * FACTOR[nivel] };
}

// Proteína en gramos de la tabla, con el extra por bajar y su tope de 2 g/kg.
function gramosProteina(persona, nivel, magra, bajando, minimoKg = 0) {
  const { proteinaKg } = tablaMacros(nivel, persona.tipo);
  const gkg = bajando ? Math.min(proteinaKg + 0.3, 2) : proteinaKg;
  return Math.max(gkg, minimoKg) * pesoProteina(persona, magra);
}

const bloqueo = (motivo) => ({ ok: false, motivo });

function motivoSinObjetivo({ edad, peso, altura, condiciones = [] }, objetivo) {
  if (!(edad >= 18)) return 'menor';
  if (condiciones.some((c) => SIN_OBJETIVO.includes(c))) return 'condicion';
  if (objetivo === 'bajar' && imc(peso, altura) < 18.5) return 'imc_bajo';
  return null;
}

// persona: { sexo, edad, peso, altura, dias, minutos, tipo, condiciones?, grasa? }
export function calcularPlan(persona, objetivo = 'mantener', ajuste = AJUSTE[objetivo][0]) {
  const motivo = motivoSinObjetivo(persona, objetivo);
  if (motivo) return bloqueo(motivo);
  const { mifflin, magra, basal, nivel, gasto } = base(persona);
  const tope = AJUSTE[objetivo][1];
  const pedido = limitar(ajuste, Math.min(0, tope), Math.max(0, tope));
  const kcal = Math.max(gasto * (1 + pedido), mifflin);
  const proteina = gramosProteina(persona, nivel, magra, objetivo === 'bajar');
  const macros = repartir(kcal, proteina, tablaMacros(nivel, persona.tipo).grasa);
  return {
    ok: true, basal, gasto, kcal, nivel, macros,
    porcentajes: porcentajes(macros),
    ajusteReal: kcal / gasto - 1,
    frenadoPorPiso: kcal > gasto * (1 + pedido) + 0.001,
  };
}

// Modo opcional. El consentimiento se pide aparte y no habilita a saltear estos requisitos.
export function calcularAgresivo(persona) {
  const { edad, peso, altura, sexo, condiciones = [] } = persona;
  if (!(edad >= 18)) return bloqueo('menor');
  if (condiciones.some((c) => SIN_AGRESIVO.includes(c))) return bloqueo('condicion');
  if (imc(peso, altura) < 30) return bloqueo('imc');
  const { magra, basal, nivel, gasto } = base(persona);
  const piso = sexo === 'hombre' ? 1500 : 1200;
  const kcal = Math.max(gasto - Math.min(gasto * 0.25, 750), piso);
  if (calcularPlan(persona, 'bajar').kcal - kcal < 100) return bloqueo('sin_diferencia');
  const macros = repartir(kcal, gramosProteina(persona, nivel, magra, true, 1.6), 0.3);
  return {
    ok: true, basal, gasto, kcal, nivel, macros,
    porcentajes: porcentajes(macros),
    ajusteReal: kcal / gasto - 1,
  };
}
