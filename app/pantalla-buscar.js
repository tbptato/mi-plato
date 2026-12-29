// Buscador de alimentos: resultados, crudo o cocido, y valores para los gramos elegidos.
import { cantidadValida, deAlimento, esFavorito } from './diario.js';
import { ESTADOS, FUENTES, agrupar, alternativas, avisos, buscar, etiqueta, porGramos } from './alimentos.js';
import { planDe } from './reparto.js';
import { $, encabezado, filasNutrientes, nuevo, numero, pintarResumen } from './ui.js';

const MAXIMO = 30;
const TEXTOS = {
  crudo_solo: 'La tabla solo lo trae crudo. Si lo pesaste cocido, estos valores no sirven: la próxima pesalo antes de cocinarlo.',
  cocido_solo: 'La tabla no trae la versión cruda de este alimento. Usá estos valores solo si lo pesaste cocido.',
  seco: 'Los valores son del producto seco, antes de agregarle agua o leche. Pesalo así.',
  sin_aclarar: 'La tabla no aclara si se midió crudo o cocido. Tomalo como aproximado.',
  aceite: 'El aceite que uses para cocinar se suma aparte.',
  no_cierra: 'En la tabla original los números de este alimento no cierran entre sí. Tomalos con cuidado.',
};

export function crearBuscador(app) {
  const alCambiar = app.recordar;
  let familias = null, cargando = null, familia = null, elegido = null, sinKcal = false;
  let receta = null; // nombre de la receta para la que se elige un ingrediente
  let pendiente = null, pestana = 'recientes';

  async function cargar() {
    cargando ??= fetch('alimentos.json').then((r) => {
      if (!r.ok) throw new Error('alimentos');
      return r.json();
    }).then((lista) => { familias = agrupar(lista); });
    try { await cargando; } catch (e) { cargando = null; throw e; }
  }

  function fila(f) {
    const li = nuevo('li'), boton = nuevo('button', '', { type: 'button' });
    const estados = [...new Set(f.versiones.map((a) => ESTADOS[a.estado]))].join(' o ').replace(/ o C/, ' o c');
    boton.append(nuevo('span', f.nombre));
    if (!sinKcal) {
      const valores = f.versiones.map((a) => a.kcal), min = Math.min(...valores), max = Math.max(...valores);
      boton.append(nuevo('b', min === max ? `${numero(min)} kcal` : `${numero(min)} a ${numero(max)} kcal`));
    }
    boton.append(nuevo('small', estados));
    if (!sinKcal) boton.append(nuevo('small', 'cada 100 g'));
    boton.onclick = () => abrirFicha(f);
    li.append(boton);
    return li;
  }

  const buscarId = (id) => {
    const f = familias.find((x) => x.versiones.some((a) => a.id === id));
    return f && { f, a: f.versiones.find((a) => a.id === id) };
  };

  const VACIOS = {
    recientes: 'Lo que vayas registrando aparece acá.',
    favoritos: 'Abrí un alimento o una receta y guardalo en favoritos.',
    recetas: 'Todavía no creaste recetas.',
  };
  // Accesos rápidos mientras no se escribe nada.
  function atajos() {
    const p = app.preferencias, cual = receta && pestana === 'recetas' ? 'recientes' : pestana;
    for (const b of $('pestanas').children) {
      b.setAttribute('aria-pressed', b.value === cual);
      b.hidden = b.value === 'recetas' && !!receta;
    }
    const lista = cual === 'recetas' ? (app.recetas() ?? []).map((r) => ({ tipo: 'receta', ref: r.id, unidad: 'porcion', cantidad: 1 })) : p?.[cual] ?? [];
    const filas = lista.map((x) => {
        const alimento = x.tipo === 'alimento' ? buscarId(x.ref) : null;
        const plato = x.tipo === 'receta' && !receta ? app.recetas()?.find((r) => r.id === x.ref) : null;
        if (!alimento && !plato) return null;
        const li = nuevo('li'), b = nuevo('button', '', { type: 'button' });
        b.append(nuevo('span', alimento ? alimento.f.nombre : plato.nombre), nuevo('small', alimento ? etiqueta(alimento.a) : 'Receta'));
        b.onclick = () => {
          if (plato) return app.abrirReceta(x);
          $('gramos').value = x.cantidad;
          abrirFicha(alimento.f, x.ref);
        };
        li.append(b);
        return li;
      }).filter(Boolean);
    const ul = nuevo('ul', '', { className: 'lista' });
    ul.append(...filas);
    $('atajos').replaceChildren(filas.length ? ul : nuevo('p', VACIOS[cual]));
  }

  function listar() {
    if (!familias) return;
    const consulta = $('consulta').value.trim();
    $('atajos').hidden = $('pestanas').hidden = !!consulta;
    if (!consulta) atajos();
    const todas = buscar(familias, consulta);
    $('resultados').replaceChildren(...todas.slice(0, MAXIMO).map(fila));
    $('estado-busqueda').textContent = !consulta ? ''
      : !todas.length ? 'No está en la tabla. Probá con una palabra más corta o con otro nombre.'
        : todas.length > MAXIMO ? `Hay ${todas.length} resultados; se ven los primeros ${MAXIMO}. Agregá otra palabra para afinar.`
          : todas.length === 1 ? '1 resultado.' : `${todas.length} resultados.`;
  }

  function abrirFicha(f, id = null) {
    familia = f;
    pendiente = null;
    // Con varias versiones no se elige por la persona: equivocarse cambia mucho las cuentas.
    elegido = f.versiones.find((a) => a.id === id) ?? (f.versiones.length === 1 ? f.versiones[0] : null);
    $('ficha-nombre').textContent = f.nombre;
    $('ficha-grupo').textContent = f.grupo;
    const hayCocido = f.versiones.some((a) => a.estado === 'cocido'), hayCrudo = f.versiones.some((a) => a.estado === 'crudo');
    $('ficha-estados').replaceChildren(
      nuevo('legend', f.versiones.length === 1 ? 'Valores para pesarlo:' : hayCocido && hayCrudo ? '¿Lo pesaste crudo o cocido?' : '¿Cómo lo pesaste?'),
      ...f.versiones.map((a) => {
        const l = nuevo('label'), r = nuevo('input', '', { type: 'radio', name: 'version', id: `v-${a.id}`, value: a.id, checked: a === elegido });
        r.onchange = () => { elegido = a; pintarFicha(); alCambiar(); };
        l.append(r, ` ${etiqueta(a)}`);
        return l;
      }),
    );
    const otras = alternativas(familias, f);
    $('ficha-otros').replaceChildren(...(otras.length && f.versiones.some((a) => a.estado === 'crudo') ? [nuevo('p', 'Parecidos que sí están cocidos:')] : []),
      ...(f.versiones.some((a) => a.estado === 'crudo') ? otras : []).map((o) => nuevo('button', o.nombre, { type: 'button', className: 'suave', onclick: () => abrirFicha(o) })));
    $('ficha-comida').value = app.comida();
    pintarFicha();
    mostrar(true);
    $('ficha-nombre').focus();
    alCambiar();
  }

  function pintarFicha() {
    $('ficha-valores').hidden = !elegido;
    $('ficha-avisos').replaceChildren(...(elegido ? avisos(familia, elegido) : []).map((a) => nuevo('li', TEXTOS[a])));
    if (!elegido) return;
    const g = $('gramos').valueAsNumber, v = cantidadValida(g, 'g') ? porGramos(elegido, g) : null;
    $('ficha-kcal').textContent = v ? '' : 'Escribí los gramos';
    const plan = planDe(app.perfil);
    pintarResumen($('ficha-resumen'), sinKcal ? null : v, plan.ok ? plan.kcal : 0);
    $('ficha-tabla').replaceChildren(...(v ? filasNutrientes(v, !sinKcal) : []));
    $('ficha-agregar').disabled = !v;
    $('ficha-agregar').textContent = receta ? 'Agregar a la receta' : app.textoAgregar();
    $('ficha-comida-fila').hidden = $('ficha-favorito').hidden = !!receta;
    $('ficha-favorito').textContent = esFavorito(app.preferencias, { tipo: 'alimento', ref: elegido.id }) ? 'Quitar de favoritos' : 'Guardar en favoritos';
    $('ficha-error').textContent = '';
  }

  function mostrar(ficha) {
    $('ficha').hidden = !ficha;
    for (const id of ['buscador', 'resultados', 'estado-busqueda', 'atajos', 'pestanas', 'eligiendo']) $(id).hidden = ficha;
    if (!receta) $('eligiendo').hidden = true;
    if (!ficha) familia = elegido = null;
    scrollTo(0, 0);
  }

  $('consulta').oninput = () => { mostrar(false); listar(); alCambiar(); };
  $('gramos').oninput = () => { pintarFicha(); alCambiar(); };
  $('volver').onclick = () => {
    const nombre = familia.nombre;
    mostrar(false);
    listar();
    // Vuelve al mismo resultado sin abrir el teclado del teléfono.
    ([...$('resultados').querySelectorAll('button')].find((b) => b.firstChild.textContent === nombre) ?? $('titulo')).focus();
    alCambiar();
  };

  $('ficha-comida').onchange = () => app.elegirComida($('ficha-comida').value);
  $('ficha-agregar').onclick = async () => {
    const gramos = $('gramos').valueAsNumber;
    if (receta) return app.ingredienteElegido(elegido, gramos);
    pendiente ??= crypto.randomUUID(); // reintentar no duplica
    $('ficha-agregar').disabled = true;
    const guardado = await app.agregar({ id: pendiente, comida: $('ficha-comida').value, ...deAlimento(elegido, gramos) });
    if (guardado) { pendiente = null; limpiar(); } else $('ficha-error').textContent = 'No se pudo guardar. Probá de nuevo.';
    $('ficha-agregar').disabled = false;
  };
  $('ficha-favorito').onclick = async () => {
    const g = $('gramos').valueAsNumber;
    const guardado = await app.favorito({ tipo: 'alimento', ref: elegido.id, unidad: 'g', cantidad: cantidadValida(g, 'g') ? g : 100 });
    pintarFicha();
    if (!guardado) $('ficha-error').textContent = 'No se pudo guardar. Probá de nuevo.';
  };
  for (const b of $('pestanas').children) b.onclick = () => { pestana = b.value; atajos(); };
  $('eligiendo-cancelar').onclick = () => app.irA('recetas');

  function limpiar() {
    $('consulta').value = '';
    $('gramos').value = 100;
    familia = elegido = null;
  }

  async function abrir(borrador) {
    sinKcal = app.sinKcal();
    encabezado(receta ? 'Elegí un ingrediente' : 'Agregar comida', receta ? `Para ${receta}.` : 'Buscá en la tabla o elegí uno de tus accesos rápidos.');
    if (borrador) { $('consulta').value = borrador.consulta ?? ''; $('gramos').value = borrador.gramos ?? 100; }
    $('reintentar').hidden = true;
    if (!familias) $('estado-busqueda').textContent = 'Abriendo la tabla de alimentos…';
    try { await cargar(); } catch {
      $('estado-busqueda').textContent = 'No se pudo abrir la tabla de alimentos. Revisá la conexión.';
      $('reintentar').hidden = false;
      return;
    }
    if (!$('fuente').childNodes.length) {
      const s = FUENTES.sara2;
      $('fuente').append(`Fuente: ${s.nombre}, adaptada. Licencia `, nuevo('a', s.licencia, { href: s.enlace, target: '_blank', rel: 'noopener' }), '. Los hidratos no incluyen la fibra y el sodio no incluye la sal que agregues.');
    }
    const abierta = borrador?.clave && familias.find((f) => f.clave === borrador.clave);
    if (abierta) return abrirFicha(abierta, borrador.id);
    if (familia) pintarFicha(); else { mostrar(false); listar(); }
    if (!familia && !app.recetas()) app.cargarRecetas().then(() => { if (!familia && !$('consulta').value) atajos(); }).catch(() => {});
  }
  $('reintentar').onclick = () => abrir();

  return { abrir, limpiar, paraReceta(nombre) { receta = nombre; if (nombre) limpiar(); }, receta: () => receta,
    borrador: () => ({ receta, consulta: $('consulta').value, gramos: $('gramos').value, clave: familia?.clave, id: elegido?.id }) };
}
