# Mi Plato

Diario de comidas con calorías y macros en español. Gratis, sin cuentas ni publicidad.

- Tus datos quedan solo en tu teléfono o navegador. No se suben a ningún lado.
- Si borrás los datos del navegador, se pierden. Guardá un respaldo desde Ajustes.
- Es una estimación para personas adultas, no un consejo médico.

## Alimentos

Los valores salen de: Ministerio de Salud de la Nación. Dirección de Salud Perinatal y Niñez. *SARA 2: Tabla de composición química de alimentos para Argentina. Compilación para ENNyS 2*. Buenos Aires, 2022. ISBN 978-950-38-0313-4.

`data/sara2.csv` y `app/alimentos.json` son una adaptación de esa tabla (otro formato, clasificación por estado y sinónimos; los valores no se cambiaron) y se comparten con su misma licencia: [CC BY-NC-SA 2.5 AR](https://creativecommons.org/licenses/by-nc-sa/2.5/ar/). No se pueden usar con fines comerciales. El Ministerio no participa de esta app ni la avala.

Para rehacerlos: `scripts/extraer_sara2.py` (PDF a CSV) y `node scripts/armar_alimentos.mjs` (CSV a JSON).

Para correr los tests: `npm test` (Node 22 o posterior).
