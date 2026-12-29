// Pantalla de macros: tres perfiles y tres deslizadores que siempre suman 100%.
import { AMDR, calcularPlan, fueraDeRango } from './calculos.js';
import { MACROS, MAS_PROTEINA, RECOMENDADO, conReparto, mover, puedeMover, redondear100 } from './reparto.js';
import { $, MOTIVOS, NOMBRES, encabezado, nuevo, numero, pintarPlato } from './ui.js';

const decimal = (n) => n.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function crearMacros({ alGuardar, alCambiar }) {
  let persona = null;
  let base = null; // plan recomendado
  let reparto = RECOMENDADO;
  let bloqueados = [];

  const filas = Object.fromEntries(MACROS.map((m) => {
    const caja = nuevo('div', '', { className: 'macro' }), arriba = nuevo('div');
    const nombre = nuevo('label', NOMBRES[m], { htmlFor: `rango-${m}` });
    const valor = nuevo('output', '', { htmlFor: `rango-${m}` });
    const traba = nuevo('button', 'Bloquear', { type: 'button' });
    const rango = nuevo('input', '', { type: 'range', id: `rango-${m}`, min: 0, max: 100, step: 1 });
    const detalle = nuevo('p');
    rango.style.setProperty('--color', `var(--${m})`);
    arriba.append(nombre, valor, traba);
    caja.append(arriba, rango, detalle);
    $('deslizadores').append(caja);
    rango.oninput = () => {
      reparto = { perfil: 'personalizado', pct: mover(enteros(), m, Number(rango.value), bloqueados) };
      cambio();
    };
    traba.onclick = () => {
      bloqueados = bloqueados.includes(m) ? bloqueados.filter((x) => x !== m) : [...bloqueados, m];
      cambio();
    };
    return [m, { valor, traba, rango, detalle }];
  }));

  const enteros = () => reparto.pct ?? redondear100(base.porcentajes);
  const cambiado = () => JSON.stringify(reparto) !== JSON.stringify(persona.reparto);

  function cambio() {
    $('guardar-macros').textContent = 'Guardar reparto';
    pintar();
    alCambiar();
  }

  function pintar() {
    const ok = base.ok;
    for (const id of ['perfiles', 'deslizadores', 'avisos-macros', 'guardar-macros', 'volver-recomendado']) $(id).hidden = !ok;
    $('macros').replaceChildren();
    if (!ok) {
      encabezado('Macros', MOTIVOS[base.motivo]);
      return pintarPlato(null);
    }
    const plan = conReparto(base, reparto);
    const pct = enteros();
    const gkg = plan.macros.proteina / persona.peso;
    encabezado('Macros', 'Repartí tus calorías como prefieras.');
    pintarPlato(pct, numero(plan.kcal), 'kcal por día');
    for (const m of MACROS) {
      const { valor, traba, rango, detalle } = filas[m];
      const fijo = bloqueados.includes(m);
      valor.textContent = `${pct[m]}%`;
      rango.value = pct[m];
      rango.style.setProperty('--v', `${pct[m]}%`);
      rango.disabled = !puedeMover(m, bloqueados);
      traba.textContent = fijo ? 'Bloqueado' : 'Bloquear';
      traba.setAttribute('aria-pressed', fijo);
      traba.setAttribute('aria-label', `Bloquear ${NOMBRES[m].toLowerCase()}`);
      detalle.textContent = `${numero(plan.macros[m])} g · ${numero(plan.macros[m] * (m === 'grasa' ? 9 : 4))} kcal`
        + (m === 'proteina' ? ` · ${decimal(gkg)} g por kilo de peso` : '');
      rango.setAttribute('aria-valuetext', `${pct[m]}%, ${numero(plan.macros[m])} gramos`);
    }
    for (const b of $('perfiles').children) b.setAttribute('aria-pressed', b.value === reparto.perfil);

    const avisos = fueraDeRango(plan.porcentajes).map((m) =>
      `${NOMBRES[m]}: ${pct[m]}%. La referencia general para adultos es de ${AMDR[m][0]} a ${AMDR[m][1]}%.`);
    if (avisos.length) avisos.push(reparto.perfil === 'recomendado'
      ? 'Queda afuera porque priorizamos la proteína para tu actividad y objetivo.' : 'Podés dejarlo así si es lo que buscás.');
    if (gkg > 2.05) avisos.push(`Son ${decimal(gkg)} g de proteína por kilo. Nuestra recomendación llega hasta 2.`);
    if (bloqueados.length > 1) avisos.push('Para mover un macro, dejá al menos dos sin bloquear.');
    $('avisos-macros').replaceChildren(...avisos.map((a) => nuevo('p', a)));

    $('guardar-macros').disabled = !cambiado();
    $('volver-recomendado').hidden = reparto.perfil === 'recomendado';
  }

  for (const b of $('perfiles').children) b.onclick = () => {
    reparto = b.value === 'recomendado' ? RECOMENDADO
      : b.value === 'mas_proteina' ? { perfil: b.value, pct: MAS_PROTEINA }
      : { perfil: b.value, pct: enteros() };
    bloqueados = [];
    cambio();
  };
  $('volver-recomendado').onclick = () => {
    reparto = RECOMENDADO;
    bloqueados = [];
    cambio();
    $('perfiles').firstElementChild.focus();
  };
  $('guardar-macros').onclick = async (e) => {
    const boton = e.currentTarget, enviado = reparto;
    boton.disabled = true;
    boton.textContent = 'Guardando…';
    const guardado = await alGuardar({ ...persona, reparto: enviado });
    if (guardado) persona = { ...persona, reparto: enviado };
    boton.textContent = !guardado ? 'No se pudo guardar. Reintentar' : cambiado() ? 'Guardar reparto' : 'Guardado';
    boton.disabled = !cambiado();
  };

  return {
    // Conserva los cambios sin guardar mientras el perfil sea el mismo.
    abrir(perfil, borrador = null) {
      if (perfil !== persona) {
        const mismo = persona && JSON.stringify(perfil) === JSON.stringify(persona);
        persona = perfil;
        if (!mismo) {
          reparto = borrador ?? perfil.reparto;
          bloqueados = [];
          $('guardar-macros').textContent = 'Guardar reparto';
        }
        base = calcularPlan(perfil, perfil.objetivo, perfil.ajuste);
      }
      pintar();
    },
    borrador: () => (persona && base.ok && cambiado() ? reparto : null),
  };
}
