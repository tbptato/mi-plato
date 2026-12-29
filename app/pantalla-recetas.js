// Recetas propias: lista, ficha para sumarla al día y editor.
import { cantidadTexto, cantidadValida, deAlimento, deReceta, esFavorito, olvidar, por100, porPorcion, sumar, valores } from './diario.js';
import { planDe } from './reparto.js';
import { $, encabezado, filasNutrientes, nuevo, numero, pintarResumen } from './ui.js';

const VACIA = () => ({ id: crypto.randomUUID(), nombre: '', items: [], porciones: 4, peso_final: null });

export function crearRecetas(app) {
  let recetas = null, abierta = null, borrador = null, esNueva = false, pendiente = null;

  async function cargar() {
    recetas = (await app.almacen.listar('recetas')).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    return recetas;
  }

  function mostrar(cual) {
    for (const id of ['lista', 'ficha', 'editor']) $(`receta-${id}`).hidden = id !== cual;
    $('receta-estado').textContent = '';
  }

  function verLista() {
    abierta = null;
    encabezado('Recetas', 'Armá tus platos una vez y sumalos cuando los comas.');
    mostrar('lista');
    $('recetas').replaceChildren(...(recetas ?? []).map((r) => {
      const li = nuevo('li'), b = nuevo('button', '', { type: 'button', onclick: () => verFicha(r) });
      b.append(nuevo('span', r.nombre));
      if (!app.sinKcal()) b.append(nuevo('b', `${numero(porPorcion(r).kcal)} kcal`));
      b.append(nuevo('small', `${r.porciones.toLocaleString('es-AR')} porciones`));
      if (!app.sinKcal()) b.append(nuevo('small', 'por porción'));
      li.append(b);
      return li;
    }));
    if (recetas && !recetas.length) $('receta-estado').textContent = 'Todavía no creaste recetas.';
  }

  function verFicha(r, acceso = null) {
    abierta = r;
    pendiente = null;
    mostrar('ficha');
    encabezado('Recetas', 'Lo que ya registraste no cambia si después editás la receta.');
    $('rf-nombre').textContent = r.nombre;
    $('rf-ingredientes').replaceChildren(...r.items.map((i) => nuevo('li', `${i.nombre} (${i.detalle.toLowerCase()}), ${cantidadTexto(i)}`)));
    $('rf-unidad').replaceChildren(new Option('Porciones', 'porcion'), ...(r.peso_final ? [new Option('Gramos', 'g')] : []));
    $('rf-unidad').value = acceso?.unidad === 'g' && r.peso_final ? 'g' : 'porcion';
    $('rf-cantidad').value = acceso && acceso.unidad === $('rf-unidad').value ? acceso.cantidad : $('rf-unidad').value === 'g' ? 100 : 1;
    $('rf-comida').value = app.comida();
    $('rf-borrar').textContent = 'Borrar receta';
    $('rf-agregar').textContent = app.textoAgregar();
    pintarFicha();
    $('rf-nombre').focus({ preventScroll: true });
    scrollTo(0, 0);
  }

  function pintarFicha() {
    const n = $('rf-cantidad').valueAsNumber, u = $('rf-unidad').value, ok = cantidadValida(n, u);
    const v = ok ? valores(deReceta(abierta, n, u)) : null;
    $('rf-kcal').textContent = ok ? '' : 'Escribí la cantidad';
    const plan = planDe(app.perfil);
    pintarResumen($('rf-resumen'), app.sinKcal() ? null : v, plan.ok ? plan.kcal : 0);
    $('rf-tabla').replaceChildren(...(v ? filasNutrientes(v, !app.sinKcal()) : []));
    $('rf-agregar').disabled = !ok;
    const fav = esFavorito(app.preferencias, { tipo: 'receta', ref: abierta.id });
    $('rf-favorito').textContent = fav ? 'Quitar de favoritos' : 'Guardar en favoritos';
  }

  function editar(r) {
    esNueva = !r;
    borrador = r ? structuredClone(r) : VACIA();
    verEditor();
    app.recordar();
  }

  function verEditor() {
    mostrar('editor');
    encabezado(esNueva ? 'Receta nueva' : 'Editar receta', 'Cargá cada ingrediente como lo pesaste, incluido el aceite.');
    $('re-nombre').value = borrador.nombre;
    $('re-porciones').value = borrador.porciones ?? '';
    $('re-peso').value = borrador.peso_final ?? '';
    $('re-error').textContent = '';
    $('re-items').replaceChildren(...borrador.items.map((i) => {
      const li = nuevo('li'), l = nuevo('label', i.nombre, { htmlFor: `ri-${i.id}` });
      l.append(nuevo('small', i.detalle));
      const g = nuevo('input', '', { type: 'number', id: `ri-${i.id}`, inputMode: 'decimal', min: 0, max: 5000, step: 'any', value: i.cantidad });
      g.oninput = () => { i.cantidad = g.valueAsNumber; pintarTotal(); app.recordar(); };
      const x = nuevo('button', 'Quitar', { type: 'button', className: 'suave', ariaLabel: `Quitar ${i.nombre}` });
      x.onclick = () => { borrador.items = borrador.items.filter((y) => y !== i); verEditor(); app.recordar(); $('re-ingrediente').focus(); };
      li.append(l, g, nuevo('span', 'g'), x);
      return li;
    }));
    pintarTotal();
    scrollTo(0, 0);
  }

  function pintarTotal() {
    const ok = borrador.items.length && borrador.items.every((i) => cantidadValida(i.cantidad, 'g')) && cantidadValida(borrador.porciones, 'porcion');
    $('re-total').textContent = !ok || app.sinKcal() ? ''
      : `Total: ${numero(sumar(borrador.items).kcal)} kcal. Por porción: ${numero(porPorcion(borrador).kcal)} kcal.`;
  }

  function cerrarEditor() {
    borrador = null;
    app.recordar();
  }

  $('receta-nueva').onclick = () => editar(null);
  $('rf-volver').onclick = verLista;
  $('rf-editar').onclick = () => editar(abierta);
  $('rf-cantidad').oninput = pintarFicha;
  $('rf-unidad').onchange = () => { $('rf-cantidad').value = $('rf-unidad').value === 'g' ? 100 : 1; pintarFicha(); };
  $('rf-comida').onchange = () => app.elegirComida($('rf-comida').value);
  $('rf-agregar').onclick = async () => {
    pendiente ??= crypto.randomUUID();
    const item = { id: pendiente, comida: $('rf-comida').value, ...deReceta(abierta, $('rf-cantidad').valueAsNumber, $('rf-unidad').value) };
    $('rf-agregar').disabled = true;
    if (!await app.agregar(item)) $('receta-estado').textContent = 'No se pudo guardar. Probá de nuevo.';
    else pendiente = null;
    $('rf-agregar').disabled = false;
  };
  $('rf-favorito').onclick = async () => {
    const u = $('rf-unidad').value, n = $('rf-cantidad').valueAsNumber;
    const guardado = await app.favorito({ tipo: 'receta', ref: abierta.id, unidad: u, cantidad: cantidadValida(n, u) ? n : u === 'g' ? 100 : 1 });
    $('receta-estado').textContent = guardado ? '' : 'No se pudo guardar. Probá de nuevo.';
    pintarFicha();
  };
  $('rf-borrar').onclick = async () => {
    if ($('rf-borrar').textContent === 'Borrar receta') { $('rf-borrar').textContent = 'Sí, borrarla'; return; }
    const { id, nombre } = abierta;
    try {
      await app.cambiar('recetas', id, () => null);
    } catch { $('receta-estado').textContent = 'No se pudo borrar. Probá de nuevo.'; return; }
    app.cambiarPreferencias((p) => olvidar(p, { tipo: 'receta', ref: id })).catch(() => {});
    recetas = recetas.filter((r) => r.id !== id);
    verLista();
    $('receta-estado').textContent = `Borraste ${nombre}. Lo que ya registraste sigue en tu diario.`;
  };

  $('re-nombre').oninput = () => { borrador.nombre = $('re-nombre').value; app.recordar(); };
  $('re-porciones').oninput = () => { borrador.porciones = $('re-porciones').valueAsNumber; pintarTotal(); app.recordar(); };
  $('re-peso').oninput = () => { borrador.peso_final = $('re-peso').value === '' && !$('re-peso').validity.badInput ? null : $('re-peso').valueAsNumber; app.recordar(); };
  $('re-ingrediente').onclick = () => app.elegirIngrediente(borrador.nombre.trim() || 'tu receta');
  $('re-cancelar').onclick = () => { const r = esNueva ? null : recetas?.find((x) => x.id === borrador.id); cerrarEditor(); if (r) verFicha(r); else verLista(); };
  $('receta-editor').onsubmit = async (e) => {
    e.preventDefault();
    const b = borrador, fallo = !b.nombre.trim() ? ['re-nombre', 'Poné un nombre.']
      : !b.items.length ? ['re-ingrediente', 'Agregá al menos un ingrediente.']
        : b.items.length > 60 ? ['re-ingrediente', 'Una receta puede tener hasta 60 ingredientes.']
          : b.items.find((i) => !cantidadValida(i.cantidad, 'g')) ? [`ri-${b.items.find((i) => !cantidadValida(i.cantidad, 'g')).id}`, 'Revisá los gramos de este ingrediente.']
            : !cantidadValida(b.porciones, 'porcion') ? ['re-porciones', 'Las porciones van de más de 0 a 50.']
              : b.peso_final !== null && !(b.peso_final >= 1 && b.peso_final <= 50000) ? ['re-peso', 'Revisá el peso final, o dejalo vacío.'] : null;
    if (fallo) { $('re-error').textContent = fallo[1]; return $(fallo[0]).focus(); }
    const r = { version: 1, id: b.id, nombre: b.nombre.trim(), items: b.items, porciones: b.porciones, peso_final: b.peso_final, guardada: Date.now() };
    $('re-guardar').disabled = true;
    try {
      await app.cambiar('recetas', r.id, () => r);
      recetas = [...(recetas ?? []).filter((x) => x.id !== r.id), r].sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
      cerrarEditor();
      verFicha(r);
    } catch { $('re-error').textContent = 'No se pudo guardar. Tu receta sigue acá: probá de nuevo.'; }
    $('re-guardar').disabled = false;
  };

  return {
    cargar,
    lista: () => recetas,
    olvidarLista() { recetas = null; abierta = null; },
    restaurar(b) { if (b) ({ borrador, esNueva } = b); },
    borrador: () => (borrador ? { borrador, esNueva } : null),
    sumarIngrediente(alimento, gramos) { borrador.items.push({ id: crypto.randomUUID(), ...deAlimento(alimento, gramos) }); },
    async abrir(acceso = null) {
      if (borrador && !acceso) return verEditor();
      verLista();
      if (!recetas) $('receta-estado').textContent = 'Abriendo tus recetas…';
      try { await cargar(); } catch {
        $('receta-estado').textContent = 'No se pudieron abrir tus recetas. Revisá la conexión.';
        return;
      }
      if (document.body.dataset.vista !== 'recetas' || borrador && !acceso || abierta) return;
      const r = acceso && recetas.find((x) => x.id === acceso.ref);
      if (r) verFicha(r, acceso); else verLista();
    },
  };
}
