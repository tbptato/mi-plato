// Arma app/alimentos.json a partir de data/sara2.csv. Uso: node scripts/armar_alimentos.mjs
// No cambia ningún valor: solo clasifica por el nombre, agrega sinónimos y marca filas dudosas.
import { readFileSync, writeFileSync } from 'node:fs';

const GRUPOS = ['', 'Verduras', 'Frutas', 'Legumbres, cereales, papa, pan y pastas', 'Leche y postres de leche', 'Yogures',
  'Quesos', 'Carnes', 'Huevos', 'Pescados y mariscos', 'Aceites', 'Frutas secas y semillas', 'Azúcares, mermeladas y dulces',
  'Golosinas y chocolates', 'Grasas', 'Snacks salados', 'Aderezos', 'Caldos y sopas', 'Postres y helados', 'Sales',
  'Bebidas con azúcar', 'Bebidas sin azúcar', 'Bebidas alcohólicas y energizantes', 'Bebidas de frutas', 'Infusiones', 'Comidas rápidas'];
const SUPLEMENTOS = '26'; // vienen cada 100 unidades, no cada 100 g

const COCCION = /(?:, | \(|, a la |, al )(hervid[oa]s?|rehogad[oa]s?|cocid[oa]s?|parrilla|horno|horno\/parrilla|rehogado\/plancha)\)?$/i;
const CRUDO = /, crud[oa]s?$/i; // con coma: "Jamón crudo" es un fiambre
const METODO = { hervid: 'hervido', rehogad: 'rehogado', cocid: '', parrilla: 'a la parrilla', horno: 'al horno',
  'horno/parrilla': 'al horno o a la parrilla', 'rehogado/plancha': 'rehogado o a la plancha' };
const SECO = /en polvo|\bpolvo\b|para preparar|deshidratad|premezcla para|, secos$|instantáneo|para diluir|en cubos?$/i;
const PREPARADO = /preparad[oa]s? a partir|instantánea preparada|\(lista para consumir/i;
// Se venden para terminar de cocinar y la tabla no aclara en qué estado se midieron.
const SIN_ACLARAR = /prefrit|congelad|hamburguesa|milanesa|nuggets|masa de|ñoquis preparados|sin freir|butifarra|cuerito|camarón|langostino|jengibre|tapas para|soja texturizada|frangollo|anchi|levadura|^harina|^(merluza|pacú|palometa|pejerrey)$/i;

// Otras formas de llamar a lo mismo. Los cortes salen de las notas al pie de SARA 2.
const SINONIMOS = [
  [/^palta/i, 'aguacate'], [/^ananá/i, 'piña'], [/^frutilla/i, 'fresa'], [/^durazno/i, 'melocotón'], [/^batata/i, 'boniato'],
  [/^choclo/i, 'maíz'], [/^manteca/i, 'mantequilla'], [/^chaucha/i, 'judías verdes'], [/^arveja/i, 'guisantes'],
  [/^porotos/i, 'frijoles alubias'], [/^ají (rojo|verde)/i, 'pimiento'], [/^champignones|^hongos/i, 'champiñones setas'],
  [/^pomelo/i, 'toronja'], [/^mandioca/i, 'yuca'], [/^pochoclo/i, 'pororó palomitas'], [/^panceta/i, 'bacon'],
  [/^facturas/i, 'medialunas vigilantes'], [/^fideos (secos|frescos)/i, 'tallarines spaghetti pasta'], [/^ricota/i, 'ricotta'],
  [/^queso (muzzarella|en hebras)/i, 'mozzarella'], [/^gaseosa/i, 'coca cola pepsi sprite fanta'], [/^gaseosa light/i, 'zero'],
  [/^pan francés/i, 'mignon flauta'], [/^huevo de gallina/i, 'huevos'], [/^pollo, pechuga/i, 'suprema'], [/^maní/i, 'cacahuate'],
  [/^papas fritas/i, 'chips'], [/^salchicha de viena/i, 'pancho'], [/^vacuno/i, 'carne de vaca bife'],
  [/^vacuno, cortes grasos/i, 'asado vacío carne picada común aguja falda alita duro matambre'],
  [/^vacuno, cortes magros/i, 'nalga bola de lomo peceto cuadrada picada desgrasada'],
  [/^vacuno, cortes semigrasos/i, 'bife angosto lomo carne picada especial roast beef paleta tortuguita palomita'],
];

export function leerCsv(texto) {
  const filas = [...texto.matchAll(/(?:"((?:[^"]|"")*)"|([^,\n]*))(,|\n)/g)];
  const tabla = [[]];
  for (const [, comillas, simple, fin] of filas) {
    tabla.at(-1).push(comillas?.replaceAll('""', '"') ?? simple);
    if (fin === '\n') tabla.push([]);
  }
  const [cabeza, ...resto] = tabla.filter((f) => f.length > 1);
  return resto.map((f) => {
    if (f.length !== cabeza.length) throw new Error(`Fila rota: ${f}`);
    return Object.fromEntries(cabeza.map((c, i) => [c, f[i]]));
  });
}

export function clasificar(original) {
  let nombre = original.replace(/\*+/g, '').replace(/(\S)\/ /g, '$1/').replace(/ ,/g, ',').replace(/\s+/g, ' ').trim();
  // Una sola fila repite los ejemplos dentro del nombre y rompe la familia.
  nombre = nombre.replace(/^(Vacuno, cortes semigrasos), \(ej:.*?\)/, '$1');
  if (CRUDO.test(nombre)) return { nombre, familia: nombre.replace(CRUDO, ''), estado: 'crudo', metodo: '' };
  const coccion = nombre.match(COCCION);
  if (coccion) { // lo que dice el nombre manda, aunque el producto sea deshidratado
    const clave = coccion[1].toLowerCase().replace(/[oa]s?$/, (f) => (/^(horno|horno\/parrilla|parrilla|rehogado\/plancha)$/i.test(coccion[1]) ? f : ''));
    return { nombre, familia: nombre.replace(COCCION, ''), estado: 'cocido', metodo: METODO[clave] };
  }
  const terminado = /^(pan |mcdonald)/i.test(nombre), aTerminar = SIN_ACLARAR.test(nombre);
  const estado = terminado ? 'listo' : /^(masa de|ñoquis)/i.test(nombre) ? 'sin_especificar'
    : PREPARADO.test(nombre) ? 'listo' : SECO.test(nombre) ? 'seco' : aTerminar ? 'sin_especificar' : 'listo';
  return { nombre, familia: nombre, estado, metodo: '' };
}

const n = (v) => (v === '' ? null : Number(v));

export function dudosa(f) {
  const [kcal, p, g, h, a, agua, ceniza, fibra] = ['kcal', 'proteina_g', 'grasa_g', 'hidratos_g', 'alcohol_g', 'agua_g', 'cenizas_g', 'fibra_g'].map((c) => n(f[c]));
  const calculadas = 4 * p + 4 * h + 9 * g + 7 * (a ?? 0);
  if (Math.abs(calculadas - kcal) > Math.max(5, 0.15 * kcal)) return true;
  return ceniza !== null && Math.abs(p + g + h + (a ?? 0) + agua + ceniza + (fibra ?? 0) - 100) > 10;
}

export function armar(csv) {
  return leerCsv(csv).filter((f) => f.grupo !== SUPLEMENTOS).map((f) => {
    const c = clasificar(f.nombre);
    return {
      id: `sara2-${f.pagina}-${f.orden}`, ...c, grupo: GRUPOS[f.grupo],
      sinonimos: SINONIMOS.filter(([r]) => r.test(c.nombre)).map(([, s]) => s).join(' '),
      kcal: n(f.kcal), proteina_g: n(f.proteina_g), hidratos_g: n(f.hidratos_g), grasa_g: n(f.grasa_g),
      fibra_g: n(f.fibra_g), sodio_mg: n(f.sodio_mg), alcohol_g: n(f.alcohol_g),
      fuente: 'sara2', verificado: !dudosa(f),
    };
  });
}

if (import.meta.main ?? process.argv[1]?.endsWith('armar_alimentos.mjs')) {
  const raiz = new URL('..', import.meta.url);
  const lista = armar(readFileSync(new URL('data/sara2.csv', raiz), 'utf8'));
  writeFileSync(new URL('app/alimentos.json', raiz), `[\n${lista.map((a) => JSON.stringify(a)).join(',\n')}\n]\n`);
  console.log(`${lista.length} alimentos, ${lista.filter((a) => !a.verificado).length} para revisar`);
}
