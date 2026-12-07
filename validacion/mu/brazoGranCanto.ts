/**
 * El brazo de palanca de los dinteles de gran canto (`brazoGranCanto`, `comprobar/muros.ts`) frente al
 * que da el propio modelo de elementos finitos.
 *
 * Un muro de una planta de 3 m con un hueco de ancho l bajo un dintel de canto h, con una carga vertical
 * repartida en su cabeza (gravedad) o una horizontal en su plano en su extremo (viento o sismo: el dintel
 * trabaja como viga de acoplamiento, con momentos de signo contrario en sus dos caras). En tres secciones
 * del dintel (junto al inicio, en el centro y junto al fin), la sección se corta por campos en franjas
 * horizontales: la resultante de tracción del modelo, T FE, es la suma de los N positivos. Se compara con
 * el tirante de la regla con el momento del modelo, |M|/z, sin el decalaje 0,5·V (que la comprobación
 * suma aparte) y sin el axil del dintel (aquí, de compresión: el efecto arco, que el brazo no cuenta).
 * regla/FE ≥ 1 es del lado seguro. Malla de 0,1 m (el mínimo, 2·ε_snap).
 *
 *   bun validacion/mu/brazoGranCanto.ts        escribe validacion/mu/out_brazo.txt
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { EsfuerzosMuros } from "../../src/compilador/esfuerzosMuros.ts";
import type { ModeloFisico, OpcionesCompilacion } from "../../src/compilador/fisico.ts";
import { brazoGranCanto } from "../../src/comprobaciones/comprobar/muros.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { CamposLaminas } from "../../src/motor/campos.ts";
import { Cortes, type Corte } from "../../src/motor/cortes.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { casosValidos } from "../../src/pruebas/comparar.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));

const E = 3e7;
const OP: OpcionesCompilacion = { tamanoMalla: 0.1, modificadores: {} };
const FRANJAS = 12;

function muro(l: number, h: number): ModeloFisico {
  const s0 = 3 - l / 2;
  return {
    plantas: [
      { id: "P1", altura: null, diafragma: "ninguno" },
      { id: "P0", altura: 3, diafragma: "ninguno" },
    ],
    materiales: [{ id: "H", tipo: "general", E, G: E / 2.4, peso: 0 }],
    secciones: [],
    muros: [{ id: "M", puntos: [[0, 0], [6, 0]], desde: "P0", hasta: "P1", espesor: 0.25, material: "H", huecos: [{ desde: s0, hasta: s0 + l, z0: 0, z1: 3 - h }] }],
    casos: [{ id: "GRAVEDAD" }, { id: "HORIZONTAL" }],
    cargas: [
      { tipo: "lineal", id: "q", caso: "GRAVEDAD", planta: "P1", puntos: [[0, 0], [6, 0]], q: [0, 0, -100] },
      { tipo: "puntual", id: "FH", caso: "HORIZONTAL", planta: "P1", x: 0, y: 0, F: [200, 0, 0] },
    ],
  } as unknown as ModeloFisico;
}

let peor = Infinity;
const lineas: string[] = [
  "Tirante de los dinteles de gran canto: la tracción del modelo (T FE, por franjas) frente a |M|/z con el brazo",
  "de brazoGranCanto (z = 0,2·(l + 1,5h), o 0,5·l si l < h, ≤ 0,9·d con d = h − 50 mm), sin el decalaje ni el axil.",
  "Muro de 0,25 m, malla de 0,1 m. regla/FE ≥ 1: del lado seguro.",
  "",
  "   l      h    l/h | caso        sección |  M (kN·m)   N (kN) | T FE (kN)  z regla (m)  |M|/z (kN)  regla/FE",
];
for (const [l, h] of [[1, 1.4], [1, 0.9], [1.5, 0.9], [2, 0.9], [2.5, 0.9]] as const) {
  const f = muro(l, h);
  const c = compilar(f, OP);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => d.mensaje).join("\n"));
  const casos = casosValidos(calcular(c.modelo));
  const em = new EsfuerzosMuros(f, c, casos, OP);
  const [d] = em.dinteles("M")!;
  if (!d) throw new Error("sin dintel");
  const cortes = new Cortes(c.modelo);
  const campos = new CamposLaminas(c.modelo);
  const zr = brazoGranCanto(l * 1000, h * 1000, h * 1000 - 50) / 1000;
  const luz = d.hasta - d.desde;
  for (const [nombre, s] of [["inicio", d.desde + 0.1 * luz], ["centro", (d.desde + d.hasta) / 2], ["fin", d.hasta - 0.1 * luz]] as const) {
    const canto = d.z1 - d.z0 - 2e-3;
    const paso = canto / FRANJAS;
    // N de cada franja (por caso) y su cota
    const tiras = Array.from({ length: FRANJAS }, (_, k) => {
      const zc = d.z0 + 1e-3 + (k + 0.5) * paso;
      const corte: Corte = { id: `tira${k}`, origen: [s, 0, zc], x: [1, 0, 0], vz: [0, 0, 1], y: [0, 0], z: [-paso / 2, paso / 2], metodo: "campos" };
      return { zc, N: cortes.cortar(corte, casos, campos).esfuerzos };
    });
    const zm = (d.z0 + d.z1) / 2;
    casos.forEach((_, ic) => {
      let [T, N, M] = [0, 0, 0];
      for (const t of tiras) {
        const n = t.N[6 * ic]!;
        N += n;
        M += n * (t.zc - zm);
        if (n > 0) T += n;
      }
      const Tr = Math.abs(M) / zr;
      lineas.push(`${l.toFixed(2)}  ${h.toFixed(2)}  ${(l / h).toFixed(2)} | ${["GRAVEDAD  ", "HORIZONTAL"][ic]}  ${nombre.padEnd(6)} | ${M.toFixed(2).padStart(8)} ${N.toFixed(1).padStart(8)} | ${T.toFixed(1).padStart(9)}  ${zr.toFixed(3).padStart(11)}  ${Tr.toFixed(1).padStart(10)}  ${T > 0.5 ? (Tr / T).toFixed(2).padStart(8) : "   sin T"}`);
      if (T > 0.5) peor = Math.min(peor, Tr / T);
    });
  }
}
lineas.push("", `El menor regla/FE con tracción en el modelo: ${peor.toFixed(2)} (≥ 1: la regla nunca da menos tirante que el modelo).`);
const salida = lineas.join("\n") + "\n";
writeFileSync(join(import.meta.dirname, "out_brazo.txt"), salida);
console.log(salida);
