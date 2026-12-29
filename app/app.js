// Arranque, navegación y guardado.
import { abrirAlmacen } from './almacen.js';
import { crearGuia } from './guia.js';
import { crearBuscador } from './pantalla-buscar.js';
import { crearMacros } from './pantalla-macros.js';
import { prepararFoto } from './pantalla-foto.js';
import { MACROS, migrar, planDe } from './reparto.js';
import { $, MOTIVOS, NOMBRES, encabezado, nuevo, numero, pintarPlato } from './ui.js';

let almacen = null;
let perfil = null;
let borradores = {};
let hayFoto = false;
let abierta = false; // ya se decidió qué mostrar al entrar

const guia = crearGuia({ alCambiar: recordar, alTerminar: async (nuevoPerfil) => {
  const guardado = await guardar(nuevoPerfil);
  if (guardado) irA('plato');
  return guardado;
} });
const macros = crearMacros({ alCambiar: recordar, alGuardar: guardar });
const buscador = crearBuscador({ alCambiar: recordar });

// Conserva lo escrito si la página se recarga por una versión nueva.
function recordar() {
  window.claude?.hot?.snapshot(() => ({ guia: guia.borrador(), macros: macros.borrador(), buscar: buscador.borrador() }));
}

function avisar(texto) {
  $('aviso').textContent = texto;
  $('aviso').hidden = !texto;
}

async function guardar(nuevoPerfil) {
  if (!almacen) return false;
  try {
    const completo = { ...nuevoPerfil, guardado: Date.now() };
    await almacen.guardar(completo);
    perfil = completo;
    avisar('');
    return true;
  } catch {
    return false;
  }
}

function mostrarPlato() {
  const plan = planDe(perfil);
  $('macros').replaceChildren();
  $('foto').hidden = !hayFoto || perfil.condiciones.includes('tca');
  if (!plan.ok) {
    encabezado('Mi Plato', MOTIVOS[plan.motivo]);
    return pintarPlato(null);
  }
  const objetivo = { mantener: 'mantener tu peso', bajar: 'bajar de peso', subir: 'subir de peso' }[perfil.objetivo];
  encabezado('Mi Plato', `${numero(plan.kcal)} kcal por día para ${objetivo}.`,
    `Es una estimación. Tus datos se guardan en ${almacen.lugar}.`);
  pintarPlato(plan.porcentajes, numero(plan.kcal), 'kcal por día');
  $('macros').replaceChildren(...MACROS.map((m) => {
    const li = nuevo('li'), color = nuevo('i');
    color.style.background = `var(--${m})`;
    li.append(color, nuevo('span', NOMBRES[m]), nuevo('b', `${numero(plan.macros[m])} g · ${numero(plan.porcentajes[m])}%`));
    return li;
  }));
}

function mostrarVista() {
  if (!abierta) return;
  const pedida = location.hash.slice(1);
  const vista = !perfil ? 'datos' : ['buscar', 'macros', 'datos'].includes(pedida) ? pedida : 'plato';
  document.body.dataset.vista = vista;
  $('nav').hidden = !perfil;
  for (const a of $('nav').children) {
    if (a.hash === `#${vista}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (vista === 'datos') guia.abrir(perfil, borradores.guia ?? guia.borrador());
  if (vista === 'macros') macros.abrir(perfil, borradores.macros);
  if (vista === 'buscar') buscador.abrir(perfil, borradores.buscar);
  if (vista === 'plato') mostrarPlato();
  borradores = {};
  scrollTo(0, 0);
}

function irA(vista) {
  if (location.hash === `#${vista}`) mostrarVista();
  else location.hash = vista;
}

async function iniciar(guardados) {
  borradores = guardados ?? {};
  addEventListener('hashchange', mostrarVista);
  prepararFoto().then((si) => {
    hayFoto = si;
    if (document.body.dataset.vista === 'plato') mostrarPlato();
  });
  const demora = setTimeout(() => avisar('Está tardando en abrir tus datos. Esperá un momento o recargá la página.'), 10000);
  try {
    const abierto = await abrirAlmacen();
    perfil = migrar(await abierto.leer());
    almacen = abierto;
    avisar('');
  } catch {
    // Sin leer lo guardado no se deja guardar: podría pisar datos existentes.
    avisar('No se pudieron abrir tus datos, así que ahora no se puede guardar. Recargá la página.');
  }
  clearTimeout(demora);
  abierta = true;
  mostrarVista();
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready(iniciar);
else iniciar(hot?.data);
