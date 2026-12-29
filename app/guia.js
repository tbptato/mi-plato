// Inicio guiado: una pregunta por pantalla. Al editar, todo junto en una sola pantalla.
import { AJUSTE, FACTOR, SIN_OBJETIVO, calcularPlan, imc } from './calculos.js';
import { MACROS, RECOMENDADO, conReparto, planDe } from './reparto.js';
import { $, MOTIVOS, NOMBRES, encabezado, nuevo, numero, pintarPlato } from './ui.js';

const RESULTADO = 4;
const NUMERICOS = ['edad', 'peso', 'altura', 'dias', 'minutos', 'ajuste'];
const AJUSTES = {
  bajar: [[-0.1, 'Suave: 10% menos'], [-0.15, 'Recomendado: 15% menos'], [-0.2, 'Máximo: 20% menos']],
  subir: [[0.05, 'Suave: 5% más'], [0.1, 'Recomendado: 10% más'], [0.15, 'Máximo: 15% más']],
};
const form = $('guia');
const pasos = [...form.querySelectorAll('.paso')];

export function crearGuia({ alTerminar, alCambiar }) {
  let paso = 0;
  let anterior = null; // perfil guardado, cuando se está editando
  let tocado = false;

  function leer() {
    const f = new FormData(form);
    const datos = { condiciones: f.getAll('condiciones') };
    for (const c of ['sexo', 'edad', 'peso', 'altura', 'dias', 'tipo', 'minutos', 'objetivo', 'ajuste'])
      datos[c] = NUMERICOS.includes(c) ? Number(f.get(c)) : f.get(c);
    return datos;
  }

  function llenar(datos) {
    form.reset();
    for (const c of ['sexo', 'edad', 'peso', 'altura', 'dias', 'tipo', 'minutos'])
      if (datos?.[c]) $(c).value = datos[c];
    for (const caja of form.querySelectorAll('[name=condiciones]')) caja.checked = !!datos?.condiciones?.includes(caja.value);
    $(`o-${datos?.objetivo ?? 'mantener'}`).checked = true;
    actualizarOpciones(datos?.ajuste);
  }

  const sinObjetivo = () => leer().condiciones.some((c) => SIN_OBJETIVO.includes(c));

  // Muestra solo las preguntas que corresponden a lo ya respondido.
  function actualizarOpciones(ajuste) {
    const { dias, peso, altura } = leer();
    for (const campo of form.querySelectorAll('[data-entrena]')) campo.hidden = dias < 3;
    const flaco = peso > 0 && altura > 0 && imc(peso, altura) < 18.5;
    $('o-bajar').disabled = flaco;
    $('sin-bajar').hidden = !flaco;
    if (flaco && $('o-bajar').checked) $('o-mantener').checked = true;
    const objetivo = form.querySelector('[name=objetivo]:checked').value;
    if ($('ajuste').dataset.objetivo !== objetivo || ajuste !== undefined) {
      const lista = AJUSTES[objetivo] ?? [[0, 'Sin ajuste']];
      const elegido = lista.some(([v]) => v === ajuste) ? ajuste : AJUSTE[objetivo][0];
      $('ajuste').replaceChildren(...lista.map(([v, t]) => new Option(t, v, v === elegido, v === elegido)));
      $('ajuste').dataset.objetivo = objetivo;
    }
    $('campo-ajuste').hidden = objetivo === 'mantener';
    if (anterior) $('paso-objetivo').classList.toggle('visible', paso !== RESULTADO && !sinObjetivo());
  }

  function errorDeDatos() {
    if (!$('sexo').value) return ['sexo', 'Elegí la fórmula para seguir.'];
    for (const [c, texto] of [['edad', 'Revisá tu edad.'], ['peso', 'Revisá tu peso: entre 30 y 300 kg.'], ['altura', 'Revisá tu altura: entre 120 y 230 cm.']])
      if (!$(c).value || !$(c).checkValidity()) return [c, texto];
    return leer().edad < 18 ? ['edad', MOTIVOS.menor] : null;
  }

  function repartoElegido() {
    if (!anterior || anterior.reparto.perfil === 'recomendado') return anterior?.reparto ?? RECOMENDADO;
    return $('r-recomendado').checked ? RECOMENDADO : anterior.reparto;
  }

  function mostrarResultado() {
    const datos = leer();
    const plan = calcularPlan(datos, datos.objetivo, datos.ajuste);
    const caja = $('explicacion');
    $('elegir-reparto').hidden = !plan.ok || !anterior || anterior.reparto.perfil === 'recomendado';
    if (!plan.ok) {
      caja.replaceChildren(nuevo('p', MOTIVOS[plan.motivo]),
        nuevo('p', 'Podés guardar tus datos igual. La app va a funcionar sin mostrarte un objetivo.'));
      return;
    }
    const final = conReparto(plan, repartoElegido());
    const signo = plan.ajusteReal > 0 ? '+' : '';
    const lineas = [
      ['Tu cuerpo en reposo', plan.basal, 'Lo que gasta en un día sin moverse.'],
      ['Con tu actividad', plan.gasto, `En reposo × ${FACTOR[plan.nivel].toLocaleString('es-AR')}, según tu entrenamiento.`],
      ['Tu objetivo diario', plan.kcal, datos.objetivo === 'mantener' ? 'Igual a tu gasto, para mantener.'
        : plan.frenadoPorPiso ? `Ajuste real: ${numero(plan.ajusteReal * 100)}%. Lo frenamos para no bajar de tu gasto en reposo.`
        : `${signo}${numero(plan.ajusteReal * 100)}% sobre tu gasto, para ${datos.objetivo}.`],
    ].map(([nombre, kcal, detalle]) => {
      const li = nuevo('li');
      li.append(nuevo('span', nombre), nuevo('b', `${numero(kcal)} kcal`), nuevo('small', detalle));
      return li;
    });
    const lista = nuevo('ul', '', { className: 'cuenta' });
    lista.append(...lineas);
    caja.replaceChildren(lista, tabla(final), nuevo('p',
      'Es una estimación. Se corrige mirando la tendencia de tu peso durante 3 a 4 semanas.', { className: 'chico' }));
    pintarPlato(final.porcentajes, numero(final.kcal), 'kcal por día');
  }

  // Con un plan anterior compara antes y después; si no, muestra solo el nuevo.
  function tabla(plan) {
    const previo = anterior && planDe(anterior);
    const comparar = previo?.ok;
    const t = nuevo('table');
    t.append(nuevo('caption', comparar ? 'Antes y después' : 'Tu reparto diario'));
    const fila = (nombre, celdas, tipo = 'td') => {
      const tr = nuevo('tr');
      tr.append(nuevo('th', nombre, { scope: tipo === 'th' ? 'col' : 'row' }), ...celdas.map((c) => nuevo(tipo, c)));
      return tr;
    };
    if (comparar) t.append(fila('', ['Antes', 'Después'], 'th'), fila('Calorías', [`${numero(previo.kcal)} kcal`, `${numero(plan.kcal)} kcal`]));
    for (const m of MACROS) {
      const celda = (p) => `${numero(p.macros[m])} g (${numero(p.porcentajes[m])}%)`;
      t.append(fila(NOMBRES[m], comparar ? [celda(previo), celda(plan)] : [celda(plan)]));
    }
    return t;
  }

  function mostrar(enfocar = true) {
    pasos.forEach((s, i) => s.classList.toggle('visible',
      anterior && paso !== RESULTADO ? i !== RESULTADO && (i !== 3 || !sinObjetivo()) : i === paso));
    $('macros').replaceChildren();
    if (anterior) {
      encabezado('Mis datos', paso === RESULTADO ? 'Mirá qué cambia antes de guardar.' : 'Cambiá lo que necesites.');
      pintarPlato(null);
    } else {
      encabezado('Empecemos', paso === 0 ? 'Cinco pasos cortos para calcular tu objetivo.' : 'Vamos bien.');
      // El plato se va llenando a medida que se avanza.
      pintarPlato(null, String(paso + 1), 'de 5');
      const hecho = (paso + 1) * 20;
      $('plato').style.background = `conic-gradient(var(--hidratos) 0 ${hecho}%, var(--vacio) 0)`;
    }
    $('error').textContent = '';
    $('atras').hidden = paso === 0;
    $('seguir').textContent = paso === RESULTADO ? 'Guardar y ver mi diario' : anterior ? 'Ver cambios' : 'Seguir';
    if (paso === RESULTADO) mostrarResultado();
    if (enfocar) {
      scrollTo(0, 0);
      (anterior && paso !== RESULTADO ? $('titulo') : pasos[paso].querySelector('h2')).focus({ preventScroll: true });
    }
  }

  function ir(nuevoPaso) {
    paso = nuevoPaso;
    mostrar();
    alCambiar();
  }

  form.addEventListener('input', () => {
    tocado = true;
    actualizarOpciones();
    $('error').textContent = '';
    if (paso === RESULTADO) mostrarResultado();
    alCambiar();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (paso === 0) {
      const error = errorDeDatos();
      if (error) {
        $('error').textContent = error[1];
        return $(error[0]).focus();
      }
    }
    if (paso === RESULTADO) {
      const persona = { ...leer(), version: 2, reparto: repartoElegido() };
      $('seguir').disabled = true;
      const guardado = await alTerminar(persona);
      $('seguir').disabled = false;
      if (guardado) tocado = false;
      else $('error').textContent = 'No se pudo guardar. Tus respuestas siguen acá: probá de nuevo.';
      return;
    }
    if (anterior) return ir(RESULTADO);
    ir(paso === 2 && sinObjetivo() ? RESULTADO : paso + 1);
  });

  $('atras').onclick = () => ir(anterior ? 0 : paso === RESULTADO && sinObjetivo() ? 2 : paso - 1);

  return {
    abrir(perfil, borrador = null) {
      anterior = perfil;
      paso = borrador?.paso ?? 0;
      tocado = !!borrador;
      llenar(borrador?.datos ?? perfil);
      mostrar(false);
    },
    borrador: () => (tocado ? { paso, datos: leer() } : null),
  };
}
