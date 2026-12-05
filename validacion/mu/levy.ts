/**
 * MU2, criterio 2 (`docs/fem3d/muros.md` §6): las franjas de un muro en dos direcciones frente a la
 * serie de Lévy (`src/pruebas/levy.ts`).
 *
 * Un depósito cuadrado de cuatro muros iguales (a × a, alto H), con la base articulada, la cabeza
 * sujeta por un apoyo lineal (ux, uy) y el empuje triangular del terreno por fuera en los cuatro: por
 * simetría las esquinas no giran (el giro de un muro y el de su vecino son el mismo y opuestos), así que
 * cada muro es una placa apoyada abajo y arriba y empotrada en los lados verticales.
 *
 * t = 0,1: con un muro más grueso, la esquina se mueve hacia dentro lo que acorta en su plano el muro
 * vecino (con 0,2, el 3 % de la flecha del centro; con 0,1, el 0,8 %) y la base y la cabeza, que no se
 * mueven, doblan la placa en vertical junto a los lados: las franjas verticales junto a la esquina salían
 * un 6,5 % altas con cualquier malla. Es el modelo (Lévy da los bordes rígidos), no las franjas.
 *
 * MU2-2: con la malla por defecto, el momento horizontal en la esquina salía hasta un 10 % bajo; con el
 * refinamiento de los muros junto a sus esquinas (`refinoMuros`, por defecto), un 5,5 %. El informe
 * lleva las dos mallas.
 *
 * Uso: bun validacion/mu/levy.ts [h]   (escribe out_levy.txt con h = 0,75, 0,25 y 0,125, con y sin `refinoMuros`)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { resolverOpciones, type ModeloFisico } from "../../src/compilador/fisico.ts";
import { EsfuerzosFranjasMuros } from "../../src/compilador/franjasMuros.ts";
import { validar } from "../../src/compilador/validar.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { Diagnosticos } from "../../src/motor/diagnosticos.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { casosValidos } from "../../src/pruebas/comparar.ts";
import { cargaTriangular, mediaLevy, type PlacaLevy } from "../../src/pruebas/levy.ts";

export const DEPOSITO = { a: 4, H: 3, t: 0.1, p0: 30, E: 3e7, nu: 0.2 };

export function depositoFisico(): ModeloFisico {
  const { a, H, t, p0, E, nu } = DEPOSITO;
  const pts: [number, number][] = [[0, 0], [a, 0], [a, a], [0, a], [0, 0]];
  return {
    plantas: [{ id: "P1", altura: null as unknown as number, diafragma: "ninguno" }, { id: "P0", altura: H, diafragma: "ninguno" }] as ModeloFisico["plantas"],
    materiales: [{ id: "H", tipo: "general", E, G: E / (2 * (1 + nu)), peso: 0 }],
    secciones: [],
    muros: [{ id: "M", puntos: pts, desde: "P0", hasta: "P1", espesor: t, material: "H", base: "articulado" }],
    apoyosLineales: [{ id: "A", planta: "P1", puntos: pts, coartados: [true, true, false, false, false, false] }],
    casos: [{ id: "EMPUJE" }],
    // Los puntos van en sentido antihorario: el terreno, por fuera, a la derecha
    cargas: [{ tipo: "empuje", id: "E", caso: "EMPUJE", muro: "M", lado: "derecho", z0: 0, z1: H, p0, p1: 0 }],
  } as ModeloFisico;
}

export const placaDeposito = (): PlacaLevy => {
  const { a, H, t, p0, E, nu } = DEPOSITO;
  return { a, b: H, D: (E * t ** 3) / (12 * (1 - nu * nu)), nu, carga: cargaTriangular(p0) };
};

export interface FilaLevy {
  franja: string;
  l: number;
  tipo: string;
  fem: number;
  levy: number;
}

/** El mx de cada estación de las franjas del primer tramo y su media de Lévy en el rectángulo de la estación (ancho de la franja × un punto a lo largo). */
export function compararDeposito(h: number, op: Record<string, unknown> = {}): { filas: FilaLevy[]; escala: { vertical: number; horizontal: number } } {
  const f = depositoFisico();
  const opciones = { tamanoMalla: h, modificadores: {}, ...op };
  const c = compilar(f, opciones);
  if (!c.valido) throw new Error(c.diagnosticos.map((d) => `${d.codigo}: ${d.mensaje}`).join("\n"));
  const casos = casosValidos(calcular(c.modelo));
  const ctx = validar(f, resolverOpciones(opciones), new Diagnosticos())!;
  const fm = new EsfuerzosFranjasMuros(ctx, c, casos);
  const p = placaDeposito();
  const { a } = DEPOSITO;
  const filas: FilaLevy[] = [];
  for (const fr of fm.franjas("M").filter((x) => x.tramo === 0)) {
    for (const e of fm.estaciones(fr.id)!.estaciones) {
      if (!e.valido) continue;
      // Vertical: My (flexión vertical) en la franja [t0, t1] a la cota l; horizontal: Mx en [t0, t1] de cota a la abscisa l
      const ref = fr.direccion === "vertical" ? mediaLevy(p, "My", fr.t0 - a / 2, fr.t1 - a / 2, e.l, e.l) : mediaLevy(p, "Mx", e.l - a / 2, e.l - a / 2, fr.t0, fr.t1);
      filas.push({ franja: fr.id, l: e.l, tipo: e.tipo, fem: e.medios[0]!, levy: ref });
    }
  }
  const mayor = (d: string) => Math.max(...filas.filter((x) => x.franja.includes(d)).map((x) => Math.abs(x.levy)));
  return { filas, escala: { vertical: mayor(":V"), horizontal: mayor(":H") } };
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  const hs = process.argv[2] ? [Number(process.argv[2])] : [0.75, 0.25, 0.125];
  const out: string[] = ["# validacion/mu/levy.ts: las franjas del muro de un depósito cuadrado frente a la serie de Lévy (MU2, criterio 2)", "", `a = ${DEPOSITO.a} m, H = ${DEPOSITO.H} m, t = ${DEPOSITO.t} m, empuje triangular p0 = ${DEPOSITO.p0} kN/m², ν = ${DEPOSITO.nu}; base articulada, cabeza apoyada, esquinas sin giro por simetría.`, "Error relativo al mayor |M| de Lévy de las franjas de esa dirección.", ""];
  for (const h of hs) for (const refinoMuros of [true, false]) {
    const t0 = performance.now();
    const { filas, escala } = compararDeposito(h, { refinoMuros });
    const err = (x: FilaLevy) => (x.fem - x.levy) / (x.franja.includes(":V") ? escala.vertical : escala.horizontal);
    out.push(`## h = ${h}, ${refinoMuros ? "con" : "sin"} refinoMuros (${((performance.now() - t0) / 1000).toFixed(1)} s)`, "", `Mayor |M| de Lévy: vertical ${escala.vertical.toFixed(3)}, horizontal ${escala.horizontal.toFixed(3)} kN·m/m.`, "");
    out.push(`Esquina (x = 0), respecto a su propio valor: ${filas.filter((x) => x.tipo === "extremo" && x.l === 0).map((x) => `${x.franja.slice(-2)} ${((x.fem / x.levy - 1) * 100).toFixed(1)} %`).join(", ")}.`, "");
    out.push("| franja | l | tipo | FEM | Lévy | error |", "|---|---|---|---|---|---|");
    for (const x of filas) if (x.tipo !== "paso" || Math.abs((x.l * 4) % 1) < 1e-9) out.push(`| ${x.franja} | ${x.l.toFixed(2)} | ${x.tipo} | ${x.fem.toFixed(3)} | ${x.levy.toFixed(3)} | ${(100 * err(x)).toFixed(2)} % |`);
    for (const d of [":V", ":H"]) {
      const fs = filas.filter((x) => x.franja.includes(d));
      const peor = fs.reduce((m, x) => (Math.abs(err(x)) > Math.abs(err(m)) ? x : m));
      out.push("", `${d === ":V" ? "Verticales" : "Horizontales"}: peor ${(100 * err(peor)).toFixed(2)} % (${peor.franja}, l = ${peor.l.toFixed(2)}, ${peor.tipo}); de las exactas (no de paso), peor ${(100 * Math.max(...fs.filter((x) => x.tipo !== "paso").map((x) => Math.abs(err(x))))).toFixed(2)} %.`);
    }
    out.push("");
  }
  if (!process.argv[2]) writeFileSync(join(import.meta.dirname, "out_levy.txt"), out.join("\n"));
  console.log(out.join("\n"));
}
