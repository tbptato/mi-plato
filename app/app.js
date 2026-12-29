import { calcularPlan } from './calculos.js';
import { abrirAlmacen } from './almacen.js';
import { abrirAnalisis } from './foto.js';

const $ = (id) => document.getElementById(id);
const nuevo = (etiqueta, texto = '') => Object.assign(document.createElement(etiqueta), { textContent: texto });
const numero = (n) => Math.round(n).toLocaleString('es-AR');
const form = $('datos');
const CAMPOS = ['sexo', 'edad', 'peso', 'altura', 'dias', 'tipo', 'minutos', 'objetivo'];
const NUMERICOS = ['edad', 'peso', 'altura', 'dias', 'minutos'];

let almacen = null;
let ejemplo = true; // todavía se ven los valores de muestra
let editado = false;
let guardando = false;

// ---- Formulario ----

function leerFormulario() {
  const f = new FormData(form);
  const perfil = Object.fromEntries(CAMPOS.map((c) => [c, NUMERICOS.includes(c) ? Number(f.get(c)) : f.get(c)]));
  return { ...perfil, condiciones: f.getAll('condiciones') };
}

function llenarFormulario(perfil) {
  for (const c of CAMPOS) if (perfil[c] != null) $(c).value = perfil[c];
  for (const caja of form.condiciones) caja.checked = (perfil.condiciones ?? []).includes(caja.value);
}

const completo = () => ['edad', 'peso', 'altura'].every((c) => $(c).value && $(c).checkValidity());

// ---- Plato ----

const MACROS = [['proteina', 'Proteína'], ['hidratos', 'Hidratos'], ['grasa', 'Grasa']];
const MOTIVOS = {
  menor: 'Esta calculadora es solo para mayores de 18 años.',
  condicion: 'Por lo que marcaste, no calculamos un objetivo. Consultalo con un profesional de la salud.',
  imc_bajo: 'Con tu peso y altura actuales no ofrecemos bajar. Podés elegir mantener o subir.',
};

function vaciarPlato(frase) {
  $('frase').textContent = frase;
  $('kcal').textContent = '–';
  $('unidad').textContent = '';
  $('nota').textContent = '';
  $('macros').replaceChildren();
  $('plato').style.background = '';
}

function mostrarPlan() {
  if (!completo()) return vaciarPlato('Revisá edad, peso y altura para ver tu plato.');
  const perfil = leerFormulario();
  const plan = calcularPlan(perfil, perfil.objetivo);
  if (!plan.ok) return vaciarPlato(MOTIVOS[plan.motivo]);

  const { macros, porcentajes: pct } = plan;
  $('frase').textContent = `${ejemplo ? 'Ejemplo: ' : ''}${numero(plan.kcal)} kcal por día para ${perfil.objetivo}.`;
  $('kcal').textContent = numero(plan.kcal);
  $('unidad').textContent = 'kcal por día';
  const a = pct.proteina, b = a + pct.hidratos;
  $('plato').style.background =
    `conic-gradient(var(--proteina) 0 ${a}%, var(--hidratos) 0 ${b}%, var(--grasa) 0)`;
  $('macros').replaceChildren(...MACROS.map(([clave, nombre]) => {
    const li = nuevo('li'), color = nuevo('i');
    color.style.background = `var(--${clave})`;
    li.append(color, nuevo('span', nombre), nuevo('b', `${numero(macros[clave])} g · ${numero(pct[clave])}%`));
    return li;
  }));
  $('nota').textContent = `Gasto estimado: ${numero(plan.gasto)} kcal. ` + (plan.frenadoPorPiso
    ? `El ajuste quedó en ${numero(plan.ajusteReal * 100)}% para no bajar de tu metabolismo basal.`
    : 'Se corrige con la tendencia de tu peso.');
}

form.addEventListener('input', () => {
  ejemplo = false;
  editado = true;
  mostrarPlan();
  window.claude?.hot?.snapshot(() => ({ perfil: leerFormulario(), editado }));
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!almacen || guardando) return;
  if (!completo()) return void ($('estado').textContent = 'Revisá edad, peso y altura antes de guardar.');
  guardando = $('guardar').disabled = true;
  $('estado').textContent = 'Guardando…';
  const perfil = leerFormulario();
  try {
    await almacen.guardar({ version: 1, ...perfil, guardado: Date.now() });
    ejemplo = false;
    editado = JSON.stringify(leerFormulario()) !== JSON.stringify(perfil);
    $('estado').textContent = `Guardado en ${almacen.lugar}.`;
    mostrarPlan();
  } catch {
    $('estado').textContent = 'No se pudo guardar. Tus datos siguen en pantalla: probá de nuevo.';
  }
  guardando = $('guardar').disabled = false;
});

async function cargar() {
  const aviso = setTimeout(() => {
    $('estado').textContent = 'Está tardando en abrir tus datos. Podés usar la calculadora mientras tanto.';
  }, 10000);
  try {
    const abierto = await abrirAlmacen();
    const perfil = await abierto.leer();
    almacen = abierto;
    $('guardar').disabled = false;
    if (perfil && !editado) {
      llenarFormulario(perfil);
      ejemplo = false;
    }
    $('estado').textContent = perfil
      ? `Datos recuperados de ${almacen.lugar}.`
      : `Todavía no guardaste nada. Se guarda en ${almacen.lugar}.`;
  } catch {
    $('estado').textContent = 'No se pudieron abrir tus datos, así que no se puede guardar. Recargá la página.';
  }
  clearTimeout(aviso);
  mostrarPlan();
}

// ---- Foto ----

const ERRORES_FOTO = {
  cancelled: 'Análisis detenido.',
  not_granted: 'No diste permiso para usar Claude. Recargá la página si cambiás de idea.',
  rate_limited: 'Llegaste al límite por ahora. Probá más tarde.',
  image_rejected: 'No se pudo leer esa imagen. Probá con otra.',
  session_expired: 'Tu sesión venció. Volvé a entrar a Claude.',
};

async function prepararFoto() {
  const analisis = await abrirAnalisis().catch(() => null);
  if (!analisis) return;
  const archivo = $('archivo');
  archivo.accept = analisis.tipos;
  $('foto').hidden = false;
  let control = null;
  $('parar').onclick = () => control?.abort();
  archivo.onchange = async () => {
    const foto = archivo.files[0];
    if (!foto) return;
    archivo.disabled = true;
    $('parar').hidden = false;
    $('alimentos').replaceChildren();
    $('dudas').replaceChildren();
    $('estado-foto').textContent = 'Mirando la foto… puede tardar un minuto.';
    control = new AbortController();
    try {
      const { alimentos, dudas } = await analisis.analizar(foto, control.signal);
      $('estado-foto').textContent = alimentos.length
        ? 'Esto es lo que parece haber. Es una estimación; todavía no se guarda ni suma calorías.'
        : 'No encontré comida en esa foto.';
      $('alimentos').replaceChildren(...alimentos.map((a) => {
        const li = nuevo('li'), izquierda = nuevo('div', a.nombre);
        const detalle = [a.estado.replace('_', ' '), a.metodo, `confianza ${a.confianza}`].filter(Boolean).join(' · ');
        izquierda.append(nuevo('span', detalle));
        const gramos = nuevo('b', `${numero(a.probable)} g`);
        gramos.append(nuevo('span', `entre ${numero(a.min)} y ${numero(a.max)}`));
        li.append(izquierda, gramos);
        return li;
      }));
      $('dudas').replaceChildren(...dudas.map((d) => nuevo('li', d)));
    } catch (e) {
      $('estado-foto').textContent = ERRORES_FOTO[e?.code] ?? 'No se pudo analizar la foto. Probá de nuevo.';
    }
    archivo.value = '';
    archivo.disabled = false;
    $('parar').hidden = true;
  };
}

// ---- Inicio ----

function iniciar(borrador) {
  if (borrador?.editado) {
    llenarFormulario(borrador.perfil);
    editado = true;
    ejemplo = false;
  }
  mostrarPlan();
  cargar();
  prepararFoto();
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready(iniciar);
else iniciar(hot?.data);
