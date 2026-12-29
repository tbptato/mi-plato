// Arranque, navegación y estado compartido entre pantallas.
import { abrirAlmacen, crearCambios } from './almacen.js';
import { alternarFavorito, anotarReciente, comidaPorHora } from './diario.js';
import { crearGuia } from './guia.js';
import { crearAjustes } from './pantalla-ajustes.js';
import { crearBuscador } from './pantalla-buscar.js';
import { prepararFoto } from './pantalla-foto.js';
import { crearHoy, nombreDia } from './pantalla-hoy.js';
import { crearMacros } from './pantalla-macros.js';
import { crearRecetas } from './pantalla-recetas.js';
import { migrar } from './reparto.js';
import { $ } from './ui.js';

const VISTAS = ['plato', 'buscar', 'recetas', 'ajustes', 'macros', 'datos'];
let borradores = {};
let hayFoto = false;
let abierta = false; // ya se decidió qué mostrar al entrar
let comidaElegida = null;
let recetaPedida = null;

const app = {
  almacen: null, perfil: null, preferencias: null,
  cambiar: () => Promise.reject(new Error('sin_almacen')),
  sinKcal: () => !!app.perfil?.condiciones.includes('tca'),
  recordar, irA,

  async guardarPerfil(nuevoPerfil) {
    if (!app.almacen) return false;
    try {
      const completo = { ...nuevoPerfil, guardado: Date.now() };
      await app.almacen.guardar('raiz', 'perfil', completo);
      app.perfil = completo;
      avisar('');
      return true;
    } catch { return false; }
  },
  async cambiarPreferencias(cambio) { app.preferencias = await app.cambiar('raiz', 'preferencias', cambio); },
  async favorito(x) {
    try { await app.cambiarPreferencias((p) => alternarFavorito(p, x)); return true; } catch { return false; }
  },

  comida: () => comidaElegida ?? comidaPorHora(new Date().getHours()),
  elegirComida(c) { comidaElegida = c; },
  textoAgregar() { const d = nombreDia(hoy.fecha()); return `Agregar ${d === 'Hoy' || d === 'Ayer' ? 'a ' : 'al '}${d.toLowerCase()}`; },
  async agregar(item) {
    try { await hoy.agregar(item); } catch { return false; }
    // Si solo falla la lista de recientes, la comida igual quedó guardada.
    app.cambiarPreferencias((p) => anotarReciente(p, item, Date.now())).catch(() => {});
    irA('plato');
    return true;
  },

  empezarAAgregar(comida) { if (comida) comidaElegida = comida; buscador.limpiar(); irA('buscar'); },
  recetas: () => recetas.lista(),
  cargarRecetas: () => recetas.cargar(),
  abrirReceta(acceso) { recetaPedida = acceso; irA('recetas'); },
  elegirIngrediente(nombre) { buscador.paraReceta(nombre); irA('buscar'); },
  ingredienteElegido(alimento, gramos) { recetas.sumarIngrediente(alimento, gramos); buscador.limpiar(); irA('recetas'); },
  importado() { hoy.olvidar(); recetas.olvidarLista(); $('nav').hidden = !app.perfil; },
};

const hoy = crearHoy(app);
const buscador = crearBuscador(app);
const recetas = crearRecetas(app);
const ajustes = crearAjustes(app);
const guia = crearGuia({ alCambiar: recordar, alTerminar: async (nuevoPerfil) => {
  const guardado = await app.guardarPerfil(nuevoPerfil);
  if (guardado) irA('plato');
  return guardado;
} });
const macros = crearMacros({ alCambiar: recordar, alGuardar: app.guardarPerfil });

// Conserva lo escrito si la página se recarga por una versión nueva.
function recordar() {
  window.claude?.hot?.snapshot(() => ({ guia: guia.borrador(), macros: macros.borrador(), buscar: buscador.borrador(), recetas: recetas.borrador(), hoy: hoy.borrador() }));
}

function avisar(texto) {
  $('aviso').textContent = texto;
  $('aviso').hidden = !texto;
}

function mostrarVista() {
  if (!abierta) return;
  const pedida = location.hash.slice(1), antes = document.body.dataset.vista;
  const vista = !app.perfil ? (pedida === 'ajustes' ? pedida : 'datos') : VISTAS.includes(pedida) ? pedida : 'plato';
  document.body.dataset.vista = vista;
  $('nav').hidden = !app.perfil;
  $('tengo-respaldo').hidden = !!app.perfil;
  const grupo = vista === 'datos' ? 'ajustes' : vista;
  for (const a of $('nav').children) {
    if (a.hash === `#${grupo}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (antes === 'plato' && vista !== 'plato') hoy.limpiarAviso();
  if (vista !== 'buscar') buscador.paraReceta(null);
  $('foto').hidden = !hayFoto || app.sinKcal();
  if (vista === 'datos') guia.abrir(app.perfil, borradores.guia ?? guia.borrador());
  if (vista === 'macros') macros.abrir(app.perfil, borradores.macros);
  if (vista === 'buscar') buscador.abrir(borradores.buscar);
  if (vista === 'recetas') { recetas.abrir(recetaPedida); recetaPedida = null; }
  if (vista === 'ajustes') ajustes.abrir();
  if (vista === 'plato') hoy.abrir(borradores.hoy);
  borradores = {};
  scrollTo(0, 0);
}

function irA(vista) {
  if (location.hash === `#${vista}`) mostrarVista();
  else location.hash = vista;
}

async function iniciar(guardados) {
  borradores = guardados ?? {};
  recetas.restaurar(borradores.recetas);
  if (borradores.buscar?.receta && borradores.recetas) buscador.paraReceta(borradores.buscar.receta);
  addEventListener('hashchange', mostrarVista);
  prepararFoto().then((si) => {
    hayFoto = si;
    $('foto').hidden = !si || app.sinKcal();
  });
  const demora = setTimeout(() => avisar('Está tardando en abrir tus datos. Esperá un momento o recargá la página.'), 10000);
  try {
    const abierto = await abrirAlmacen();
    const [perfil, preferencias] = await Promise.all([abierto.leer('raiz', 'perfil'), abierto.leer('raiz', 'preferencias')]);
    app.perfil = migrar(perfil);
    app.preferencias = preferencias;
    app.almacen = abierto;
    app.cambiar = crearCambios(abierto);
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
