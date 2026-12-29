// Prueba de reconocimiento de alimentos. Solo aparece donde Claude puede mirar fotos.
import { abrirAnalisis } from './foto.js';
import { $, nuevo, numero } from './ui.js';

const ERRORES = {
  cancelled: 'Análisis detenido.',
  not_granted: 'No diste permiso para usar Claude. Recargá la página si cambiás de idea.',
  rate_limited: 'Llegaste al límite por ahora. Probá más tarde.',
  image_rejected: 'No se pudo leer esa imagen. Probá con otra.',
  session_expired: 'Tu sesión venció. Volvé a entrar a Claude.',
};

function filaAlimento(a) {
  const li = nuevo('li'), izquierda = nuevo('div', a.nombre), gramos = nuevo('b', `${numero(a.probable)} g`);
  const detalle = [a.estado.replace('_', ' '), a.metodo, `confianza ${a.confianza}`].filter(Boolean).join(' · ');
  izquierda.append(nuevo('span', detalle));
  gramos.append(nuevo('span', `entre ${numero(a.min)} y ${numero(a.max)}`));
  li.append(izquierda, gramos);
  return li;
}

// Devuelve si se pueden analizar fotos acá.
export async function prepararFoto() {
  const analisis = await abrirAnalisis().catch(() => null);
  if (!analisis) return false;
  const archivo = $('archivo');
  archivo.accept = analisis.tipos;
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
      $('alimentos').replaceChildren(...alimentos.map(filaAlimento));
      $('dudas').replaceChildren(...dudas.map((d) => nuevo('li', d)));
    } catch (e) {
      $('estado-foto').textContent = ERRORES[e?.code] ?? 'No se pudo analizar la foto. Probá de nuevo.';
    }
    archivo.value = '';
    archivo.disabled = false;
    $('parar').hidden = true;
  };
  return true;
}
