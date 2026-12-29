// Dónde se guardan los datos. En Claude: zona privada de la persona en la base del
// artifact. Fuera de Claude (GitHub Pages): solo en este teléfono o navegador.

const CLAVE = 'mi-plato/perfil';

const local = {
  lugar: 'este dispositivo',
  async leer() { return JSON.parse(localStorage.getItem(CLAVE)); },
  async guardar(perfil) { localStorage.setItem(CLAVE, JSON.stringify(perfil)); },
};

// Falla si estamos en Claude pero la base no está disponible: no hay que simular
// un guardado local que después se perdería.
export async function abrirAlmacen() {
  if (!window.claude) return local;
  const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
  const id = await user?.id();
  if (!db || !id) throw new Error('sin_base');
  const doc = db.doc(`data/users/${id}/perfil`);
  return {
    lugar: 'tu cuenta de Claude',
    async leer() {
      const snap = await doc.get();
      if (!snap.exists && snap.metadata?.fromCache) throw new Error('sin_conexion');
      return snap.exists ? { ...snap.data() } : null;
    },
    guardar: (perfil) => doc.set(perfil),
  };
}
