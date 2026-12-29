"""Convierte el PDF de SARA 2 en data/sara2.csv, celda por celda.

Uso: .venv/Scripts/python scripts/extraer_sara2.py data/raw/sara2/sara2.pdf data/sara2.csv
Requiere pymupdf. Las tablas están giradas: cada alimento es una franja vertical y cada
nutriente una horizontal. Se usa la cuadrícula dibujada, no el orden del texto.
Un dato en blanco queda vacío (nunca 0). Cualquier cosa inesperada corta la ejecución.
"""
import csv, re, sys
from difflib import SequenceMatcher
from multiprocessing import Pool
import pymupdf

PRIMERA, ULTIMA = 18, 139
# Encabezado del PDF -> columna. Solo se guarda lo que usa la app o sus controles.
MACROS = {'Valor energético': 'kcal', 'Agua': 'agua_g', 'Proteínas': 'proteina_g', 'Lípidos totales': 'grasa_g',
          'Carbohidratos disponibles': 'hidratos_g', 'Carbohidratos totales': 'hidratos_totales_g',
          'Azúcar total': 'azucar_g', 'Fibra alimentaria': 'fibra_g', 'Alcohol': 'alcohol_g'}
MINERALES = {'Cenizas': 'cenizas_g', 'Sodio': 'sodio_mg'}
UNIDADES = {'kcal': 'kcal', 'sodio_mg': 'mg'}
COLUMNAS = ['grupo', 'pagina', 'orden', 'nombre', *MACROS.values(), *MINERALES.values()]
NUMERO = re.compile(r'^\d+(,\d+)?$')

centro = lambda b: ((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)
limpio = lambda s: re.sub(r'\s+', ' ', s).strip()

def lineas(pagina):
    for bloque in pagina.get_text('dict')['blocks']:
        for l in bloque.get('lines', []):
            texto = limpio(''.join(s['text'] for s in l['spans']))
            if texto:
                yield (round(l['dir'][0]), round(l['dir'][1])), l['bbox'], texto

def leer_pagina(args):
    try: return *leer(*args), None
    except ValueError as e: return [], [], str(e)

def trazos(pagina):
    """Bordes dibujados: (vertical?, posición, desde, hasta)."""
    for d in pagina.get_drawings():
        for it in d['items']:
            if it[0] == 'l': pares = [(it[1], it[2])]
            elif it[0] == 're':
                r = it[1]
                pares = [(r.tl, r.bl), (r.tr, r.br), (r.tl, r.tr), (r.bl, r.br)]
            else: continue
            for a, b in pares:
                if abs(a.x - b.x) < 0.5 and abs(a.y - b.y) > 2: yield True, a.x, min(a.y, b.y), max(a.y, b.y)
                elif abs(a.y - b.y) < 0.5 and abs(a.x - b.x) > 2: yield False, a.y, min(a.x, b.x), max(a.x, b.x)

def bordes(segmentos, desde, hasta):
    """Posiciones de las líneas que cruzan toda la tabla (o casi: los encabezados combinados cortan algunas)."""
    grupos = []
    for pos, a, b in sorted(segmentos):
        if grupos and pos - grupos[-1][0][-1] < 1.5: grupos[-1][0].append(pos); grupos[-1][1].append((a, b))
        else: grupos.append(([pos], [(a, b)]))
    salida = []
    for posiciones, tramos in grupos:
        cubierto, fin = 0, desde
        for a, b in sorted(tramos):
            a, b = max(a, fin), min(b, hasta)
            if b > a: cubierto += b - a; fin = b
        if cubierto >= 0.7 * (hasta - desde): salida.append(sum(posiciones) / len(posiciones))
    return salida

def franja(limites, v):
    return next((i for i in range(len(limites) - 1) if limites[i] < v < limites[i + 1]), None)

def leer(ruta, n):
    pagina = pymupdf.open(ruta)[n - 1]
    todas, segs = list(lineas(pagina)), list(trazos(pagina))
    titulos = sorted((b[0], t) for d, b, t in todas if d == (0, -1) and re.match(r'tabla\s*\d+', t, re.I))
    if not titulos: raise ValueError(f'pág. {n}: sin título')
    salida, notas = [], []
    for i, (x, titulo) in enumerate(titulos):
        fin = titulos[i + 1][0] if i + 1 < len(titulos) else pagina.rect.x1
        textos = [l for l in todas if x + 1 < centro(l[1])[0] < fin and l[2] != titulo and l[2] != 'ENNYS 2']
        v = [(p, a, b) for vert, p, a, b in segs if vert and x < p < fin]
        h = [(p, a, b) for vert, p, a, b in segs if not vert and x < (a + b) / 2 < fin]
        # Descarta marcas sueltas al pie de página: el extremo de la tabla se repite en muchas líneas.
        extremos = [round(b) for _, _, b in h]
        derecha = max(e for e in set(extremos) if sum(abs(e - o) <= 1 for o in extremos) >= 5)
        ys = bordes(h, min(a for _, a, _ in h), derecha)
        if len(ys) < 10: raise ValueError(f'pág. {n}: cuadrícula incompleta {len(ys)}')
        xs = bordes(v, ys[0], ys[-1])
        # La franja de unidades separa los encabezados de los alimentos.
        unidad = [(franja(xs, centro(b)[0]), franja(ys, centro(b)[1]), t) for d, b, t in textos
                  if d == (0, -1) and re.fullmatch(r'k?cal|m?g|µg|μg', t, re.I)]
        ux = {u[0] for u in unidad}
        if len(ux) != 1 or None in ux: raise ValueError(f'pág. {n}: franja de unidades {ux}')
        ux = ux.pop()
        buscados = MACROS if 'macronutrientes' in titulo.lower() else MINERALES
        cabeza, celdas = {}, {}
        for d, b, t in textos:
            cx, cy = centro(b)
            fx, fy = franja(xs, cx), franja(ys, cy)
            if cx < xs[ux]:
                if d == (-1, 0): cabeza.setdefault(fy, []).append((b, t))
            elif fx is None or fy is None: notas += [] if t.isdigit() else [t]
            elif fx > ux:
                # El texto tiene que entrar entero en su celda (los nombres ocupan la última franja).
                if b[3] > ys[fy + 1] + 2 or b[1] < ys[fy] - 2: raise ValueError(f'pág. {n}: "{t}" desborda su celda')
                celdas.setdefault((fx, fy), []).append((b, t))
        filas = {}
        for fy, ls in cabeza.items():
            rotulo = limpio(' '.join(t for _, t in sorted(ls, key=lambda l: l[0][0], reverse=True)))
            if rotulo in buscados: filas[buscados[rotulo]] = fy
        falta = set(buscados.values()) - set(filas)
        if falta: raise ValueError(f'pág. {n}: faltan {falta} en {list(cabeza.values())}')
        for col, fy in filas.items():
            u = [t.lower() for _, y, t in unidad if y == fy]
            if u != [UNIDADES.get(col, 'g')]: raise ValueError(f'pág. {n}: unidad de {col}: {u}')
        ultima = len(ys) - 2
        for k in range(ux + 1, len(xs) - 1):
            # Une los renglones de una celda; un guion al final de renglón es una palabra cortada.
            unir = lambda ls: re.sub(r'(?<=[A-Za-zÁÉÍÓÚÑáéíóúñ])-\n(?=[A-Za-zÁÉÍÓÚÑáéíóúñ])', '', '\n'.join(
                t for _, t in sorted(ls, key=lambda l: (round(l[0][0]), -l[0][3])))).replace('\n', ' ')
            nombre = unir(celdas.get((k, ultima), []))
            valores = {col: unir(celdas.get((k, fy), [])) for col, fy in filas.items()}
            if not nombre: raise ValueError(f'pág. {n}: fila {k - ux} sin nombre: {valores}')
            salida.append((n, i, buscados is MACROS, titulo, k - ux - 1, nombre, valores))
    return salida, notas

def main(ruta, destino):
    with Pool(6) as pool:
        paginas = pool.map(leer_pagina, [(ruta, n) for n in range(PRIMERA, ULTIMA + 1)], 4)
    errores = [e for *_, e in paginas if e]
    if errores: sys.exit('\n'.join(errores))
    filas = [f for p, *_ in paginas for f in p]
    a, b = [f for f in filas if f[2]], [f for f in filas if not f[2]]
    # Cada alimento se une con sus minerales por nombre y en orden. Uno sin par queda con minerales vacíos.
    clave = lambda s: re.sub(r'[\W_]', '', s.lower())
    pares, sin_par = [], []
    cruce = SequenceMatcher(None, [clave(x[5]) for x in a], [clave(y[5]) for y in b], autojunk=False)
    for op, i, j, u, v in cruce.get_opcodes():
        if op == 'equal': pares += zip(a[i:j], b[u:v])
        elif op == 'delete':
            pares += [(x, None) for x in a[i:j]]; sin_par += [(x[0], x[5]) for x in a[i:j]]
        else: raise ValueError(f'minerales sin alimento: {[(y[0], y[5]) for y in b[u:v]]}')
    raros, finales = [], []
    for x, y in pares:
        valores = {**x[6], **(y[6] if y else dict.fromkeys(MINERALES.values(), ''))}
        for col, v in valores.items():
            if v and not NUMERO.match(v): raros.append((x[0], x[5], col, v))
        grupo = int(re.search(r'\d+', x[3])[0])
        finales.append({'grupo': grupo, 'pagina': x[0], 'orden': x[4] + 1, 'nombre': x[5],
                        **{k: v.replace(',', '.') for k, v in valores.items()}})
    print(len(finales), 'alimentos')
    print('notas al pie:', *[(PRIMERA + i, x) for i, (_, ns, _) in enumerate(paginas) for x in ns], sep='\n  ')
    print('sin fila de minerales en el PDF:', *sin_par, sep='\n  ')
    print('valores no numéricos:', *raros, sep='\n  ')
    with open(destino, 'w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, COLUMNAS, lineterminator='\n'); w.writeheader(); w.writerows(finales)

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main(*sys.argv[1:])
