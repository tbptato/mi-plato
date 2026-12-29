// Dónde se guardan los datos. En Claude: zona privada de la persona en la base del
// artifact. Fuera de Claude (GitHub Pages): solo en este teléfono o navegador.
// Colecciones: 'raiz' (perfil, preferencias), 'dias' (uno por fecha) y 'recetas'.

const ESPERA_MS = 15000;
const PAGINA = 100; // los días con fotos pesan más
const MAX_LOCAL = 3.5e6; // el navegador da unos 5 millones: se reserva lugar para las comidas

// 'mi-plato' fue el primer nombre: no cambiarlo, ahí están los datos de cada persona.
const claveLocal = (coleccion, id) => (coleccion === 'raiz' ? `mi-plato/${id}` : `mi-plato/${coleccion}/${id}`);

const local = {
  lugar: 'este dispositivo',
  hayLugar: () => Object.keys(localStorage).reduce((s, k) => s + k.length + localStorage.getItem(k).length, 0) < MAX_LOCAL,
  async leer(coleccion, id) { return JSON.parse(localStorage.getItem(claveLocal(coleccion, id))); },
  async guardar(coleccion, id, valor) {
    localStorage.setItem(claveLocal(coleccion, id), JSON.stringify(valor));
    navigator.storage?.persist?.().catch(() => {}); // pide que el navegador no lo borre por falta de espacio
  },
  async borrar(coleccion, id) { localStorage.removeItem(claveLocal(coleccion, id)); },
  async listar(coleccion) {
    const inicio = claveLocal(coleccion, '');
    return Object.keys(localStorage).filter((k) => k.startsWith(inicio)).sort().map((k) => JSON.parse(localStorage.getItem(k)));
  },
};

function conLimite(promesa) {
  let reloj;
  return Promise.race([promesa, new Promise((_, no) => { reloj = setTimeout(() => no(new Error('demora')), ESPERA_MS); })])
    .finally(() => clearTimeout(reloj));
}

// Falla si estamos en Claude pero la base no está disponible: no hay que simular
// un guardado local que después se perdería.
export async function abrirAlmacen() {
  if (!window.claude) return local;
  const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
  const id = await user?.id();
  if (!db || !id) throw new Error('sin_base');
  const coleccion = (c) => db.collection(c === 'raiz' ? `data/users/${id}` : `data/users/${id}/lists/${c}`);
  return {
    lugar: 'tu cuenta de Claude',
    hayLugar: () => true,
    // `fresco`: exige una respuesta confirmada, para no guardar encima de una copia vieja.
    async leer(c, doc, fresco = false) {
      const snap = await conLimite(coleccion(c).doc(doc).get());
      if (snap.metadata?.fromCache && (fresco || !snap.exists)) throw new Error('sin_conexion');
      return snap.exists ? structuredClone(snap.data()) : null;
    },
    guardar: (c, doc, valor) => conLimite(coleccion(c).doc(doc).set(valor)),
    borrar: (c, doc) => conLimite(coleccion(c).doc(doc).delete()),
    async listar(c) {
      const todos = [];
      for (let ultimo = null; ;) {
        let consulta = coleccion(c).orderBy('id');
        if (ultimo !== null) consulta = consulta.where('id', '>', ultimo);
        const r = await conLimite(consulta.limit(PAGINA).get());
        if (r.metadata?.fromCache) throw new Error('sin_conexion');
        todos.push(...r.docs.map((d) => structuredClone(d.data())));
        if (r.docs.length < PAGINA) return todos;
        ultimo = todos.at(-1).id;
      }
    },
  };
}

// Cambios de a uno y siempre sobre lo último guardado, por si se usó otro dispositivo o pestaña.
export function crearCambios(almacen) {
  let cola = Promise.resolve();
  return (coleccion, id, cambio) => {
    const tarea = cola.then(async () => {
      const valor = cambio(await almacen.leer(coleccion, id, true));
      if (valor === null) await almacen.borrar(coleccion, id);
      else await almacen.guardar(coleccion, id, valor);
      return valor;
    });
    cola = tarea.catch(() => {});
    return tarea;
  };
}
