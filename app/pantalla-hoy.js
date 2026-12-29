// Pantalla principal: lo que se comió en el día frente al objetivo.
import { COMIDAS, aDate, cantidadTexto, cantidadValida, fechaDe, moverFecha, ponerFoto, ponerItem, quitarFoto, quitarItem, sumar, sumarDeFoto, tocaRespaldo, valores } from './diario.js';
import { crearFotos } from './pantalla-foto.js';
import { MACROS, planDe } from './reparto.js';
import { $, MOTIVOS, NOMBRES, dato, encabezado, nuevo, numero, pintarAnillo } from './ui.js';

const KCAL_POR_G = { proteina: 4, hidratos: 4, grasa: 9 };
const ORDEN = ['grasa', 'hidratos', 'proteina'];
const SOL = '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.400 1.400M5.6 18.400 7 17M17 7l1.400-1.400"/>';
const BAJO = '<path d="M7 16a5 5 0 0 1 10 0M3 20h18M12 5v3M4.500 9l2 1.600M19.500 9l-2 1.600"/>';
const ICONOS = {
  desayuno: BAJO, almuerzo: SOL, cena: '<path d="M19 14.500A8 8 0 1 1 9.500 5a6.500 6.500 0 0 0 9.500 9.500z"/>',
  merienda: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h2a2.500 2.500 0 0 1 0 5h-2M8 3v3M12 3v3"/>',
  colacion: '<path d="M12 8c-6-3-8 2-7 6s4 7 7 5c3 2 6-1 7-5s-1-9-7-6zM12 8c0-2 1-4 3-5"/>',
};
const CAMARA = '<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="4"/>';
const icono = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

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
  const conComidas = new Map(); // fecha -> si tiene algo registrado
  const cerradas = new Set(); // tarjetas plegadas

  const semana = () => {
    const lunes = moverFecha(fecha, -((aDate(fecha).getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => moverFecha(lunes, i));
  };

  function pintarSemana() {
    const hoy = fechaDe();
    if (dia) conComidas.set(fecha, dia.items.length > 0);
    $('semana').replaceChildren(...semana().map((f) => {
      const hecho = !!conComidas.get(f), b = nuevo('button', '', { type: 'button', disabled: f > hoy, className: hecho ? 'hecho' : '', onclick: () => ir(f) });
      const largo = aDate(f).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
      b.setAttribute('aria-label', `${largo}${hecho ? ', con comidas registradas' : ''}`);
      if (f === fecha) b.setAttribute('aria-current', 'date');
      b.append(nuevo('i', hecho ? '✓' : String(aDate(f).getDate())), nuevo('span', 'DLMXJVS'[aDate(f).getDay()]));
      return b;
    }));
  }

  // Las marcas de la semana son un extra: si no se pueden leer, el diario sigue igual.
  async function leerSemana() {
    const faltan = semana().filter((f) => f <= fechaDe() && f !== fecha && !conComidas.has(f));
    if (!faltan.length) return;
    await Promise.all(faltan.map(async (f) => {
      try { conComidas.set(f, !!(await app.almacen.leer('dias', f))?.items.length); } catch { /* queda sin marca */ }
    }));
    pintarSemana();
  }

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
    leerSemana();
  }

  function pintar() {
    if (document.body.dataset.vista !== 'plato') return;
    const items = dia?.items ?? [], sinKcal = app.sinKcal(), hoy = fechaDe();
    $('dia').textContent = nombreDia(fecha, hoy);
    $('dia-despues').disabled = fecha >= hoy;
    $('respaldo-aviso').hidden = !tocaRespaldo(app.preferencias, Date.now());
    pintarSemana();
    const plan = planDe(app.perfil), meta = plan.ok ? plan.kcal : 0;
    pintarTotales(items, sinKcal, plan, meta);
    $('comidas').replaceChildren(...Object.keys(COMIDAS).map((c) => tarjeta(c, items.filter((i) => i.comida === c), sinKcal, meta)));
  }

  const porcentaje = (kcal, meta) => (meta && kcal !== null ? `${numero((kcal / meta) * 100)}%` : '–');

  function tarjeta(c, lista, sinKcal, meta) {
    const s = nuevo('section', '', { className: 'tarjeta' }), cabeza = nuevo('div', '', { className: 'cabeza' }), total = sumar(lista);
    const titulo = nuevo('h3'), mas = nuevo('button', '+', { type: 'button', className: 'mas', onclick: () => app.empezarAAgregar(c) });
    titulo.innerHTML = icono(ICONOS[c]);
    titulo.append(COMIDAS[c]);
    mas.setAttribute('aria-label', `Agregar a ${COMIDAS[c].toLowerCase()}`);
    cabeza.append(titulo);
    if (!sinKcal && lista.length) {
      const k = nuevo('p');
      k.append(nuevo('b', dato(total.kcal)), nuevo('small', 'kcal'));
      cabeza.append(k);
    }
    cabeza.append(mas);
    if (!sinKcal) {
      const camara = nuevo('button', '', { type: 'button', className: 'mas camara', disabled: !!fotos.aviso(fecha, c)?.ocupado, onclick: () => fotos.elegir(fecha, c) });
      camara.innerHTML = icono(CAMARA);
      camara.setAttribute('aria-label', `Foto de ${COMIDAS[c].toLowerCase()}`);
      cabeza.append(camara);
    }
    s.append(cabeza);
    const propias = (dia?.fotos ?? []).filter((x) => x.comida === c), aviso = fotos.aviso(fecha, c);
    if (propias.length || aviso) {
      const tira = nuevo('div', '', { className: 'fotos' });
      tira.append(...propias.map((x, i) => {
        const b = nuevo('button', '', { type: 'button', onclick: () => verFoto(x) });
        b.setAttribute('aria-label', `Ver foto ${i + 1} de ${COMIDAS[c].toLowerCase()}`);
        b.append(nuevo('img', '', { src: x.img, alt: '', width: 56, height: 56 }));
        return b;
      }));
      if (aviso) {
        const p = nuevo('p', `${aviso.texto} `);
        p.setAttribute('role', 'status');
        p.append(nuevo('button', aviso.boton, { type: 'button', className: 'enlace', onclick: aviso.accion }));
        tira.append(p);
      }
      s.append(tira);
    }
    if (!lista.length) return s;
    const ul = nuevo('ul', '', { className: 'lista', id: `items-${c}`, hidden: cerradas.has(c) });
    const plegar = nuevo('button', '', { type: 'button', className: sinKcal ? 'plegar solo' : 'plegar franja' });
    if (sinKcal) plegar.append(nuevo('span', lista.length === 1 ? '1 alimento' : `${lista.length} alimentos`));
    else {
      plegar.append(...ORDEN.map((m) => {
        const x = nuevo('span');
        x.append(nuevo('span', `${NOMBRES[m]} `, { className: 'oculto' }), dato(total[`${m}_g`]));
        return x;
      }), nuevo('span', porcentaje(total.kcal, meta)));
    }
    plegar.insertAdjacentHTML('beforeend', icono('<path d="m6 9 6 6 6-6"/>'));
    plegar.setAttribute('aria-expanded', !cerradas.has(c));
    plegar.setAttribute('aria-controls', ul.id);
    plegar.onclick = () => {
      if (!cerradas.delete(c)) cerradas.add(c);
      ul.hidden = cerradas.has(c);
      plegar.setAttribute('aria-expanded', !ul.hidden);
    };
    ul.append(...lista.map((i) => {
      const li = nuevo('li'), b = nuevo('button', '', { type: 'button', onclick: () => editar(i) });
      b.append(nuevo('span', i.nombre));
      if (!sinKcal) b.append(nuevo('b', dato(valores(i).kcal)));
      b.append(nuevo('small', `${i.detalle} · ${cantidadTexto(i)}${i.foto ? ' · por foto' : ''}`));
      li.append(b);
      return li;
    }));
    s.append(plegar, ul);
    return s;
  }

  function pintarTotales(items, sinKcal, plan, meta) {
    encabezado('Diario', '');
    $('totales').hidden = $('resumen').hidden = sinKcal;
    if (sinKcal) return;
    const total = sumar(items), comido = numero(total.kcal);
    $('totales').replaceChildren(...[...ORDEN.map((m) => [NOMBRES[m], dato(total[`${m}_g`])]), ['Meta', porcentaje(total.kcal, meta)], ['Calorías', dato(total.kcal)]].map(([n, x]) => {
      const d = nuevo('div');
      d.append(nuevo('span', n), nuevo('b', x));
      return d;
    }));
    $('llevas').textContent = meta ? `Llevás ${comido} de ${numero(meta)} kcal.` : `Llevás ${comido} kcal.`;
    $('sin-meta').textContent = plan.ok ? '' : MOTIVOS[plan.motivo];
    // El anillo se llena con lo comido; lo que falta queda vacío.
    const partes = MACROS.map((m) => total[`${m}_g`] * KCAL_POR_G[m]);
    const entero = Math.max(meta, partes.reduce((a, b) => a + b, 0)) || 1;
    pintarAnillo($('dona'), Object.fromEntries(MACROS.map((m, i) => [m, (partes[i] / entero) * 100])));
    $('dona-centro').textContent = meta ? porcentaje(total.kcal, meta) : comido;
    $('dona-unidad').textContent = meta ? 'de tu meta' : 'kcal';
    $('macros').replaceChildren(...ORDEN.map((m) => {
      const li = nuevo('li'), g = total[`${m}_g`], objetivo = plan.ok ? plan.macros[m] : 0;
      li.append(nuevo('span', NOMBRES[m]), nuevo('b', objetivo ? `${dato(g)} de ${numero(objetivo)} g` : `${dato(g)} g`));
      if (objetivo) {
        const barra = nuevo('i'), relleno = nuevo('i');
        relleno.style.cssText = `width:${Math.min(100, (g / objetivo) * 100)}%;background:var(--${m})`;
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

  const fotos = crearFotos(app, { guardar: cambiar, pintar });
  let viendo = null;
  function verFoto(x) {
    const n = (dia?.items ?? []).filter((i) => i.foto === x.id).length;
    viendo = { f: fecha, x, items: dia.items.filter((i) => i.foto === x.id) };
    $('ver-foto-titulo').textContent = COMIDAS[x.comida];
    $('ver-foto-img').src = x.img;
    $('ver-foto-texto').textContent = n ? `De esta foto ${n === 1 ? 'salió 1 alimento' : `salieron ${n} alimentos`}.` : 'Esta foto no sumó alimentos.';
    $('ver-foto-error').textContent = '';
    $('foto-quitar-todo').hidden = !n;
    $('foto-quitar').textContent = n ? 'Quitar solo la foto' : 'Quitar foto';
    $('ver-foto').showModal();
  }
  async function sacarFoto(conAlimentos) {
    const { f, x, items } = viendo;
    try {
      await app.cambiar('dias', f, (d) => quitarFoto(d, f, x.id, conAlimentos));
      fotos.quitar(x.id);
      await leer();
      $('ver-foto').close();
      avisar(conAlimentos ? 'Quitaste la foto y sus alimentos.' : 'Quitaste la foto.',
        { f, texto: 'La foto está de vuelta.', volver: (d) => sumarDeFoto(ponerFoto(d, f, x), f, x.id, conAlimentos ? items : []) });
    } catch { $('ver-foto-error').textContent = 'No se pudo quitar. Probá de nuevo.'; }
  }
  $('foto-quitar-todo').onclick = () => sacarFoto(true);
  $('foto-quitar').onclick = () => sacarFoto(false);
  $('ver-foto-cerrar').onclick = () => $('ver-foto').close();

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
    terminar(() => cambiar(f, (d) => quitarItem(d, f, item.id)), `Quitaste ${item.nombre}.`, { f, texto: `${item.nombre} está de vuelta.`, volver: (d) => ponerItem(d, f, item) });
  };
  $('editar-cancelar').onclick = () => $('editar').close();
  $('deshacer').onclick = async () => {
    const { f, texto, volver } = quitado;
    try {
      await cambiar(f, volver);
      avisar(texto);
    } catch { $('estado-dia').textContent = 'No se pudo deshacer. Probá de nuevo.'; }
  };
  $('dia-antes').onclick = () => ir(moverFecha(fecha, -1));
  $('dia-despues').onclick = () => ir(moverFecha(fecha, 1));
  $('reintentar-dia').onclick = () => { avisar(''); leer(); };
  $('respaldo-ir').onclick = () => app.irA('ajustes');
  $('respaldo-despues').onclick = () => app.cambiarPreferencias((p) => ({ version: 1, ...p, pospuesto: Date.now() })).then(pintar).catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && document.body.dataset.vista === 'plato' && app.perfil && !document.querySelector('dialog[open]')) { pintar(); leer(); }
  });

  return {
    fecha: alDia,
    abrir(borrador) {
      if (borrador?.fecha && borrador.fecha < fechaDe()) { fecha = borrador.fecha; eraHoy = false; dia = null; }
      alDia();
      pintar();
      leer();
    },
    olvidar() { dia = null; conComidas.clear(); },
    async agregar(item) {
      const f = alDia();
      await cambiar(f, (d) => ponerItem(d, f, item));
      avisar(`Agregaste ${item.nombre}: ${cantidadTexto(item)}, en ${['desayuno', 'almuerzo'].includes(item.comida) ? 'el' : 'la'} ${COMIDAS[item.comida].toLowerCase()}.`);
    },
    limpiarAviso: () => avisar(''),
    borrador: () => (eraHoy ? null : { fecha }),
  };
}
