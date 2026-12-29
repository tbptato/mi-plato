// Pantalla principal: lo que se comió en el día frente al objetivo.
import { COMIDAS, aDate, cantidadTexto, cantidadValida, fechaDe, moverFecha, ponerItem, quitarItem, sumar, tocaRespaldo, valores } from './diario.js';
import { MACROS, planDe } from './reparto.js';
import { $, MOTIVOS, NOMBRES, encabezado, nuevo, numero, pintarPlato } from './ui.js';

const KCAL_POR_G = { proteina: 4, hidratos: 4, grasa: 9 };

export function nombreDia(fecha, hoy = fechaDe()) {
  if (fecha === hoy) return 'Hoy';
  if (fecha === moverFecha(hoy, -1)) return 'Ayer';
  const t = aDate(fecha).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  return t[0].toUpperCase() + t.slice(1);
}

export function crearHoy(app) {
  let fecha = fechaDe(), eraHoy = true;
  let dia = null; // null: todavía no se leyó
  let quitado = null, editando = null, vuelta = 0;

  function alDia() {
    // Si la app quedó abierta y pasó la medianoche, "Hoy" tiene que ser el día nuevo.
    if (eraHoy && fecha !== fechaDe()) { fecha = fechaDe(); dia = null; }
    return fecha;
  }

  async function leer() {
    const pedido = ++vuelta, f = alDia();
    $('estado-dia').textContent ||= dia ? '' : 'Abriendo el día…';
    try {
      const leido = (await app.almacen.leer('dias', f)) ?? { version: 1, id: f, items: [] };
      if (pedido !== vuelta) return;
      if ($('estado-dia').textContent === 'Abriendo el día…') $('estado-dia').textContent = '';
      dia = leido;
    } catch {
      if (pedido !== vuelta) return;
      $('estado-dia').textContent = 'No se pudo abrir este día. Revisá la conexión.';
      $('reintentar-dia').hidden = false;
      return;
    }
    $('reintentar-dia').hidden = true;
    pintar();
  }

  function pintar() {
    if (document.body.dataset.vista !== 'plato') return;
    const items = dia?.items ?? [], sinKcal = app.sinKcal(), hoy = fechaDe();
    $('dia').textContent = nombreDia(fecha, hoy);
    $('dia-despues').disabled = fecha >= hoy;
    $('respaldo-aviso').hidden = !tocaRespaldo(app.preferencias, Date.now());
    pintarTotales(items, sinKcal);
    const grupos = Object.keys(COMIDAS).map((c) => [c, items.filter((i) => i.comida === c)]).filter(([, l]) => l.length);
    $('comidas').replaceChildren(...grupos.map(([c, lista]) => {
      const s = nuevo('section'), titulo = nuevo('h3', COMIDAS[c]), ul = nuevo('ul', '', { className: 'lista' });
      if (!sinKcal) titulo.append(nuevo('span', `${numero(sumar(lista).kcal)} kcal`));
      ul.append(...lista.map((i) => {
        const li = nuevo('li'), b = nuevo('button', '', { type: 'button', onclick: () => editar(i) });
        b.append(nuevo('span', i.nombre));
        if (!sinKcal) b.append(nuevo('b', `${numero(valores(i).kcal)} kcal`));
        b.append(nuevo('small', `${i.detalle} · ${cantidadTexto(i)}`));
        li.append(b);
        return li;
      }));
      s.append(titulo, ul);
      return s;
    }));
    if (dia && !items.length) $('comidas').replaceChildren(nuevo('p', 'Todavía no hay comidas en este día.'));
  }

  function pintarTotales(items, sinKcal) {
    const plan = planDe(app.perfil), total = sumar(items);
    if (sinKcal) {
      encabezado('Mi Plato', 'Tu registro de comidas.');
      pintarPlato(null);
      return $('macros').replaceChildren();
    }
    const comido = numero(total.kcal);
    if (plan.ok) encabezado('Mi Plato', `Llevás ${comido} de ${numero(plan.kcal)} kcal.`);
    else encabezado('Mi Plato', `Llevás ${comido} kcal.`, MOTIVOS[plan.motivo]);
    // El plato se llena con lo comido; lo que falta queda vacío.
    const partes = MACROS.map((m) => total[`${m}_g`] * KCAL_POR_G[m]);
    const entero = Math.max(plan.ok ? plan.kcal : 0, partes.reduce((a, b) => a + b, 0)) || 1;
    pintarPlato(Object.fromEntries(MACROS.map((m, i) => [m, (partes[i] / entero) * 100])), comido, plan.ok ? `de ${numero(plan.kcal)} kcal` : 'kcal');
    $('macros').replaceChildren(...MACROS.map((m) => {
      const li = nuevo('li'), g = total[`${m}_g`], meta = plan.ok ? plan.macros[m] : 0;
      li.append(nuevo('span', NOMBRES[m]), nuevo('b', meta ? `${numero(g)} de ${numero(meta)} g` : `${numero(g)} g`));
      if (meta) {
        const barra = nuevo('i'), relleno = nuevo('i');
        relleno.style.cssText = `width:${Math.min(100, (g / meta) * 100)}%;background:var(--${m})`;
        barra.append(relleno);
        li.append(barra);
      }
      return li;
    }));
  }

  // Aplica un cambio al día y muestra el resultado; si falla, no se muestra como guardado.
  async function cambiar(f, cambio) {
    const nuevoDia = await app.cambiar('dias', f, cambio);
    if (f === fecha) { vuelta++; dia = nuevoDia; pintar(); }
  }

  function avisar(texto, deshacer = null) {
    quitado = deshacer;
    $('estado-dia').textContent = texto;
    $('deshacer').hidden = !deshacer;
  }

  function ir(f) {
    fecha = f;
    eraHoy = f === fechaDe();
    dia = null;
    avisar('');
    pintar();
    leer();
    app.recordar();
  }

  function editar(item) {
    editando = item;
    $('editar-nombre').textContent = item.nombre;
    $('editar-detalle').textContent = item.detalle;
    $('editar-unidad').textContent = item.unidad === 'g' ? 'Gramos' : 'Porciones';
    $('editar-cantidad').value = item.cantidad;
    $('editar-comida').value = item.comida;
    $('editar-error').textContent = '';
    $('editar').showModal();
  }

  async function terminar(accion, texto, deshacer) {
    const botones = $('editar').querySelectorAll('button');
    botones.forEach((b) => { b.disabled = true; });
    try {
      await accion();
      $('editar').close();
      avisar(texto, deshacer);
    } catch {
      $('editar-error').textContent = 'No se pudo guardar. Probá de nuevo.';
    }
    botones.forEach((b) => { b.disabled = false; });
  }

  $('editar-form').onsubmit = (e) => {
    e.preventDefault();
    const cantidad = $('editar-cantidad').valueAsNumber, f = fecha;
    if (!cantidadValida(cantidad, editando.unidad)) {
      $('editar-error').textContent = 'Revisá la cantidad.';
      return $('editar-cantidad').focus();
    }
    const item = { ...editando, cantidad, comida: $('editar-comida').value };
    terminar(() => cambiar(f, (d) => ponerItem(d, f, item)), 'Cambio guardado.');
  };
  $('editar-quitar').onclick = () => {
    const item = editando, f = fecha;
    terminar(() => cambiar(f, (d) => quitarItem(d, f, item.id)), `Quitaste ${item.nombre}.`, { f, item });
  };
  $('editar-cancelar').onclick = () => $('editar').close();
  $('deshacer').onclick = async () => {
    const { f, item } = quitado;
    try {
      await cambiar(f, (d) => ponerItem(d, f, item));
      avisar(`${item.nombre} está de vuelta.`);
    } catch { $('estado-dia').textContent = 'No se pudo deshacer. Probá de nuevo.'; }
  };
  $('dia-antes').onclick = () => ir(moverFecha(fecha, -1));
  $('dia-despues').onclick = () => ir(moverFecha(fecha, 1));
  $('reintentar-dia').onclick = () => { avisar(''); leer(); };
  $('agregar').onclick = app.empezarAAgregar;
  $('respaldo-ir').onclick = () => app.irA('ajustes');
  $('respaldo-despues').onclick = () => app.cambiarPreferencias((p) => ({ version: 1, ...p, pospuesto: Date.now() })).then(pintar).catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && document.body.dataset.vista === 'plato' && app.perfil && !$('editar').open) { pintar(); leer(); }
  });

  return {
    fecha: alDia,
    abrir(borrador) {
      if (borrador?.fecha && borrador.fecha < fechaDe()) { fecha = borrador.fecha; eraHoy = false; dia = null; }
      alDia();
      pintar();
      leer();
    },
    olvidar() { dia = null; },
    async agregar(item) {
      const f = alDia();
      await cambiar(f, (d) => ponerItem(d, f, item));
      avisar(`Agregaste ${item.nombre}: ${cantidadTexto(item)}, en ${['desayuno', 'almuerzo'].includes(item.comida) ? 'el' : 'la'} ${COMIDAS[item.comida].toLowerCase()}.`);
    },
    limpiarAviso: () => avisar(''),
    borrador: () => (eraHoy ? null : { fecha }),
  };
}
