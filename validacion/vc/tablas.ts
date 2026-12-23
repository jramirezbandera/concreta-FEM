/**
 * Las tablas D.3 a D.7, D.10, D.11 y 3.6 del DB SE-AE que usa el programa (`src/normas/cteVientoCubiertas.ts`), casilla a casilla
 * contra el texto de la publicación oficial. El texto no va en el repositorio: se saca del PDF con
 * `pdftotext -layout DBSE-AE.pdf ae.txt` y se pasa su ruta.
 *
 *     bun validacion/vc/tablas.ts ae.txt
 */
import { readFileSync } from "node:fs";
import { D10_UN_AGUA, D11_DOS_AGUAS, D4_PLANA, D5_ALTO, D5_BAJO, D5_LATERAL, D6_PARALELA, D6_PERPENDICULAR, D7_CUATRO, TABLA_36, TABLA_D3, type TablaCpe, type TablaMarquesina } from "../../src/normas/cteVientoCubiertas.ts";

const texto = readFileSync(process.argv[2]!, "utf8");
const trozo = (desde: string, hasta: string, a = 0): string => {
  const i = texto.indexOf(desde, a);
  const j = texto.indexOf(hasta, i + desde.length);
  if (i < 0 || j < 0) throw new Error(`No encuentro «${desde}» … «${hasta}»`);
  return texto.slice(i, j);
};
/** Los coeficientes de una línea (con decimales o ±1, ±2 y 0 sueltos detrás de la columna de las áreas). */
const numeros = (l: string): number[] =>
  [...l.replace(/-?\d+º.*?θ.*$/, "").replace(/-?\d+º/g, " ").replace(/[≥≤]\s*\d+(,\d+)?/g, " ").matchAll(/(?<![\w,])[+-]?\d+(?:,\d+)?(?![\w,º])/g)].map((x) => Number(x[0].replace(",", ".")) || 0);
const lineas = (t: string) => t.split("\n").filter((l) => !/SE-AE|Tabla|Direcci|Pendiente|Zona|cubierta/.test(l)).map(numeros).filter((x) => x.length);

let [bien, mal] = [0, 0];
const comparar = (que: string, norma: readonly number[], nuestra: readonly number[]) => {
  const igual = norma.length === nuestra.length && norma.every((v, i) => v === nuestra[i]);
  if (igual) bien += norma.length;
  else {
    mal++;
    console.log(`  ${que}: norma ${norma.join(" ")} · programa ${nuestra.join(" ")}`);
  }
};
/** Las filas de una tabla en el orden de la norma: con A ≥ 10, la de succión y la de presión; con A ≤ 1, igual. */
const filas = (t: TablaCpe) => t.filas.flatMap((f) => (["A10", "A1"] as const).flatMap((k) => [0, 1].map((s) => ({ que: `${f.alpha}° ${k} ${s ? "presión" : "succión"}`, v: f[k].map((c) => c[s as 0 | 1]) })))).filter((x) => x.v.some((v) => v !== null));

function porFilas(nombre: string, t: TablaCpe, trozoNorma: string): void {
  console.log(nombre);
  const n = t.zonas.length;
  const N = lineas(trozoNorma).filter((x) => x.length === n);
  const P = filas(t);
  if (N.length !== P.length) console.log(`  ${N.length} filas en la norma y ${P.length} en el programa`, ++mal);
  P.forEach((p, i) => comparar(p.que, N[i] ?? [], p.v.map((v) => v ?? Number.NaN)));
}

const d5 = trozo("Tabla D.5 Cubiertas a un agua", "Tabla D.6 Cubiertas");
const [a5, b5, c5] = [d5.slice(0, d5.indexOf("\nb) ")), d5.slice(d5.indexOf("\nb) "), d5.indexOf("\nc) ")), d5.slice(d5.indexOf("\nc) "))];
porFilas("D.5 a)", D5_BAJO, a5);
porFilas("D.5 b)", D5_ALTO, b5);
// La errata de la casilla Fsup de 15° (2,9 sin signo) es la que se corrige
porFilas("D.5 c), con la errata de «2,9» corregida", D5_LATERAL, c5.replace(/(\s)2,9(\s)/, "$1-2,9$2"));

const d6 = trozo("Tabla D.6 Cubiertas a dos aguas", "Tabla D.7 Cubiertas");
porFilas("D.6 b)", D6_PARALELA, d6.slice(d6.indexOf("\nb) ")));
// La D.6 a) parte en dos líneas las filas de ±5° y mezcla los dos signos en una: se comparan por pendiente y área,
// todos los valores de cada casilla sin su orden
const sinOrden = (nombre: string, t: TablaCpe, trozoNorma: string): void => {
  console.log(`${nombre}, los valores de cada pendiente y área, sin orden`);
  const N = lineas(trozoNorma).flat();
  let i = 0;
  const orden = (x: number[]) => [...x].sort((p, q) => p - q);
  for (const f of t.filas)
    for (const k of ["A10", "A1"] as const) {
      const v = f[k].flatMap((c) => c.filter((y): y is number => y !== null));
      comparar(`${f.alpha}° ${k}`, orden(N.slice(i, i + v.length)), orden(v));
      i += v.length;
    }
  if (i !== N.length) console.log(`  ${N.length - i} valores de más en la norma`, ++mal);
};
sinOrden("D.6 a)", D6_PERPENDICULAR, d6.slice(0, d6.indexOf("\nb) ")));
sinOrden("D.7", D7_CUATRO, trozo("Tabla D.7 Cubiertas a cuatro aguas", "Nota:"));
// De la D.4, los bordes con aristas: sus dos primeras filas, con el −0,2 de la I en la línea de debajo
sinOrden("D.4, bordes con aristas", D4_PLANA, trozo("Tabla D.4 Cubiertas planas", "0,025"));

// Las marquesinas: por pendiente, hacia abajo y hacia arriba con φ = 0 y φ = 1, en el orden de la norma
const marquesinas = (nombre: string, t: TablaMarquesina, trozoNorma: string): void => {
  console.log(nombre);
  // Los φ de la columna de la obstrucción, sueltos o detrás de la pendiente, no son coeficientes
  const N = lineas(trozoNorma.replace(/0 ≤ ϕ ≤ 1/g, " ")).map((x) => x.slice(-t.zonas.length)).filter((x) => x.length === t.zonas.length);
  const P = t.filas.flatMap((f) => [f.abajo, f.arriba0, f.arriba1].map((v, k) => ({ que: `${f.alpha}° ${["abajo", "arriba φ = 0", "arriba φ = 1"][k]}`, v })));
  if (N.length !== P.length) console.log(`  ${N.length} filas en la norma y ${P.length} en el programa`, ++mal);
  P.forEach((q, i) => comparar(q.que, N[i] ?? [], q.v));
};
marquesinas("D.10", D10_UN_AGUA, trozo("Tabla D.10 Marquesinas a un agua", "Notas:"));
marquesinas("D.11", D11_DOS_AGUAS, trozo("Tabla D.11 Marquesinas a dos aguas", "Notas:"));

console.log("3.6");
{
  const N = lineas(trozo("Tabla 3.6 Coeficientes", "Fig. 3.1")).filter((x) => x.length === 11);
  comparar("la fracción de huecos", N[0] ?? [], TABLA_36[0].map((_, i) => i / 10));
  TABLA_36.forEach((f, i) => comparar(i ? "esbeltez ≥ 4" : "esbeltez ≤ 1", N[i + 1] ?? [], f));
}

// La D.3 no repite lo que no cambia con h/d (comillas) y mezcla las áreas con la primera columna: el último de la línea es E y el penúltimo, D
console.log("D.3");
{
  const N = lineas(trozo("Tabla D.3 Paramentos verticales", "Tabla D.4 Cubiertas").replace(/^[^“\n-]*(?=“|-\d)/gm, "")).filter((x) => x.some((v) => v < 0));
  let [A, B, C, D] = [0, 0, 0, 0];
  N.forEach((x, i) => {
    if (x.length === 5) [A, B, C, D] = x as [number, number, number, number];
    else if (x.length === 2) D = x[0]!;
    const [fa, fh] = [Math.floor(i / 3), i % 3];
    comparar(`A de la fila ${fa + 1}, h/d ${[5, 1, 0.25][fh]}`, [A, B, C, D, x.at(-1)!], (["A", "B", "C", "D", "E"] as const).map((z) => TABLA_D3[z][fa]?.[fh] ?? Number.NaN));
  });
  if (N.length !== 12) console.log(`  ${N.length} filas en la norma`, ++mal);
}
console.log(`${bien} coeficientes iguales, ${mal} diferencias`);
process.exit(mal ? 1 : 0);
