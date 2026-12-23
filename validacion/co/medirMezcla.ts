/**
 * CO2-n (docs/fem3d/comprobaciones.md §8.58): el acero de las vigas, por su despiece, con la propuesta
 * de antes (una armadura por zona) y con corridas y refuerzos de diámetros distintos.
 *
 *   bun validacion/co/medirMezcla.ts [proyecto.json…] > validacion/co/out_medirMezcla.txt
 *
 * Sin proyectos, el pórtico de las pruebas (con viento y cargado con el sismo) y la vivienda. El tiempo es
 * sólo información.
 */
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { leerProyecto } from "../../src/agente/proyecto.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico, OpcionesCompilacion } from "../../src/compilador/fisico.ts";
import type { DatosArmado } from "../../src/comprobaciones/armado.ts";
import { despiecePortico } from "../../src/comprobaciones/despieceVigas.ts";
import { datosDespiece, porticosDe } from "../../src/comprobaciones/porticos.ts";
import { armadoPropuestoVigas, comprobarVigas } from "../../src/comprobaciones/vigas.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { porticoVigas } from "./modelosVigas.ts";

const ficheros = process.argv.slice(2);
const RAIZ = join(import.meta.dirname, "..", "..");
await iniciarNucleo(readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm")));

function medir(nombre: string, modelo: ModeloFisico, opciones: OpcionesCompilacion = {}, datos?: DatosArmado) {
  const c = compilar(modelo, opciones);
  if (!c.valido) throw new Error(`${nombre}: no compila`);
  const r = calcular(c.modelo);
  if (!r.valido) throw new Error(`${nombre}: no calcula`);
  const q = new Consultas(modelo, c, r.casos, opciones, r.modal);
  comprobarVigas(q, undefined, datos);
  const ps = porticosDe(q);
  const hacer = (mezclar: boolean) => {
    const t0 = performance.now();
    const v = comprobarVigas(q, undefined, datos, { proponer: true, mezclar });
    if (!v.valido) throw new Error(`${nombre}: no propone`);
    const s = (performance.now() - t0) / 1000;
    const armado = armadoPropuestoVigas(v.valor, undefined);
    let [kg, largas, barras] = [0, 0, 0];
    const por = new Map<number, number>();
    for (const p of ps) {
      const d = despiecePortico(p, Object.fromEntries(p.vanos.map((x) => [x.clave, armado[x.viga]?.[x.vano]])), datosDespiece(p, datos));
      kg += d.acero.total;
      for (const b of d.barras) {
        const k = d.medicion.find((m) => m.marca === String(b.marca))!.kg;
        largas += k;
        barras += b.n;
        por.set(b.diametro, (por.get(b.diametro) ?? 0) + k);
      }
    }
    return { v: v.valor, armado, s, kg, largas, barras, por: [...por].sort((a, b) => a[0] - b[0]).map(([o, k]) => `Ø${o} ${Math.round(k)}`).join(", ") };
  };
  const [a, b] = [hacer(false), hacer(true)];
  const pct = (x: number, y: number) => `${y >= x ? "+" : ""}${((100 * (y - x)) / x).toFixed(1)} %`;
  console.log(`== ${nombre}: ${a.v.resumen.vanos} vanos en ${ps.length} pórticos`);
  for (const [que, x] of [["antes", a], ["mezclando", b]] as const) console.log(`  ${que}: cumplen ${x.v.resumen.cumplen}, sin propuesta ${x.v.resumen.sinArmado}; ${x.kg.toFixed(0)} kg (${x.largas.toFixed(0)} de barras largas: ${x.por}), ${x.barras} barras; ${x.v.resumen.llamadas} llamadas al módulo, ${x.s.toFixed(1)} s`);
  const vs = b.v.vigas.flatMap((g) => g.vanos.map((y) => ({ g, y, antes: a.v.vigas.find((z) => z.viga === g.viga)!.vanos[y.vano]! })));
  const cambian = vs.filter((x) => x.y.texto !== x.antes.texto);
  console.log(`  acero total ${pct(a.kg, b.kg)}; barras largas ${pct(a.largas, b.largas)}; cambian ${cambian.length} vanos (refuerzo arriba en ${vs.filter((x) => x.y.armado?.refuerzoInicio || x.y.armado?.refuerzoFin).length}, abajo en ${vs.filter((x) => x.y.armado?.refuerzoInferior).length}); dejan de cumplir ${vs.filter((x) => x.antes.cumple && !x.y.cumple).length}`);
  for (const x of cambian.slice(0, ficheros.length ? 14 : 100)) console.log(`    ${x.g.viga}/${x.y.vano} (${x.g.seccion}): ${x.antes.texto}  →  ${x.y.texto}`);
  console.log("");
}

if (!ficheros.length) {
  medir("pórtico con viento", porticoVigas());
  medir("pórtico cargado con sismo", porticoVigas({ cm: 40, q: 25, sismo: true }));
}
for (const f of ficheros.length ? ficheros : [join(RAIZ, "ejemplos", "vivienda", "proyecto.json")]) {
  const l = leerProyecto(readFileSync(f, "utf8"));
  if (!l.valido) throw new Error(`${f}: no se lee`);
  medir(basename(f) === "proyecto.json" ? "vivienda" : basename(f, ".json"), l.proyecto.modelo, l.proyecto.opciones, l.proyecto.obra?.armado);
}
