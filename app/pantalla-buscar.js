// Buscador de alimentos: resultados, crudo o cocido, y valores para los gramos elegidos.
import { ESTADOS, FUENTES, agrupar, alternativas, avisos, buscar, etiqueta, porGramos } from './alimentos.js';
import { $, encabezado, nuevo, numero } from './ui.js';

const MAXIMO = 30;
const TEXTOS = {
  crudo_solo: 'La tabla solo lo trae crudo. Si lo pesaste cocido, estos valores no sirven: la próxima pesalo antes de cocinarlo.',
  cocido_solo: 'La tabla no trae la versión cruda de este alimento. Usá estos valores solo si lo pesaste cocido.',
  seco: 'Los valores son del producto seco, antes de agregarle agua o leche. Pesalo así.',
  sin_aclarar: 'La tabla no aclara si se midió crudo o cocido. Tomalo como aproximado.',
  aceite: 'El aceite que uses para cocinar se suma aparte.',
  no_cierra: 'En la tabla original los números de este alimento no cierran entre sí. Tomalos con cuidado.',
};
const FILAS = [['proteina_g', 'Proteína'], ['hidratos_g', 'Hidratos'], ['grasa_g', 'Grasa'], ['fibra_g', 'Fibra'], ['alcohol_g', 'Alcohol'], ['sodio_mg', 'Sodio']];
const decimal = (n) => n.toLocaleString('es-AR', { maximumFractionDigits: n < 10 ? 1 : 0 });

export function crearBuscador({ alCambiar }) {
  let familias = null, cargando = null, familia = null, elegido = null, sinKcal = false;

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

  function listar() {
    if (!familias) return;
    const consulta = $('consulta').value.trim(), todas = buscar(familias, consulta);
    $('resultados').replaceChildren(...todas.slice(0, MAXIMO).map(fila));
    $('estado-busqueda').textContent = !consulta ? ''
      : !todas.length ? 'No está en la tabla. Probá con una palabra más corta o con otro nombre.'
        : todas.length > MAXIMO ? `Hay ${todas.length} resultados; se ven los primeros ${MAXIMO}. Agregá otra palabra para afinar.`
          : todas.length === 1 ? '1 resultado.' : `${todas.length} resultados.`;
  }

  function abrirFicha(f, id = null) {
    familia = f;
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
    pintarFicha();
    mostrar(true);
    $('ficha-nombre').focus();
    alCambiar();
  }

  function pintarFicha() {
    $('ficha-valores').hidden = !elegido;
    $('ficha-avisos').replaceChildren(...(elegido ? avisos(familia, elegido) : []).map((a) => nuevo('li', TEXTOS[a])));
    if (!elegido) return;
    const campo = $('gramos'), v = campo.validity.valid ? porGramos(elegido, campo.valueAsNumber) : null;
    $('ficha-kcal').textContent = !v ? 'Escribí los gramos' : sinKcal ? '' : `${numero(v.kcal)} kcal`;
    $('ficha-tabla').replaceChildren(...(v ? FILAS : []).filter(([n]) => n !== 'alcohol_g' || v[n]).map(([n, nombre]) => {
      const tr = nuevo('tr');
      tr.append(nuevo('th', nombre, { scope: 'row' }), nuevo('td', v[n] === null ? 'sin dato' : `${decimal(v[n])} ${n.endsWith('mg') ? 'mg' : 'g'}`));
      return tr;
    }));
  }

  function mostrar(ficha) {
    $('ficha').hidden = !ficha;
    for (const id of ['buscador', 'resultados', 'estado-busqueda']) $(id).hidden = ficha;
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

  async function abrir(perfil, borrador) {
    sinKcal = !!perfil?.condiciones?.includes('tca');
    encabezado('Alimentos', 'Para consultar. Todavía no se suman a tu día.');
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
  }
  $('reintentar').onclick = () => abrir({ condiciones: sinKcal ? ['tca'] : [] });

  return { abrir, borrador: () => ({ consulta: $('consulta').value, gramos: $('gramos').value, clave: familia?.clave, id: elegido?.id }) };
}
