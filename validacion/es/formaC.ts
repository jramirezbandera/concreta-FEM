/**
 * La escalera en C (`docs/fem3d/escaleras.md` §14): las vigas del programa frente a la misma escalera en la malla, con
 * los dos rellanos sobre muretes en sus bordes de fuera, la llegada que desliza y, además, sujeta en los dos forjados.
 *
 *   bun validacion/es/formaC.ts > validacion/es/out_formaC.txt
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { calcularEscalera, tiroSujeta } from "../../src/compilador/escaleras.ts";
import type { ApoyoLineal, CargaFisica, Escalera, Losa, ModeloFisico, Vec2 } from "../../src/compilador/fisico.ts";
import { plantaEscalera } from "../../src/compilador/plantaEscalera.ts";
import { estacionesViga, momento } from "../../src/compilador/vigaQuebrada.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import type { Comparacion } from "./formas.ts";

const suma = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
const base: Escalera = {
  id: "E", desde: "B", hasta: "A", forma: "C", inicio: [0, 0], direccion: 0, giro: "izquierda", ancho: 1.1, huella: 0.28, tabicas: [6, 6, 6],
  canto: 0.16, material: "H", rellano: { en: "fondo", apoyo: "murete", espesor: 0.12, material: "H" }, solado: 0.5, uso: 3,
};
export const CASOS_C: [string, Escalera][] = [
  ["6 + 6 + 6", base],
  ["7 + 4 + 7, ojo corto", { ...base, tabicas: [7, 4, 7] }],
  ["4 + 10 + 4, ojo largo", { ...base, tabicas: [4, 10, 4] }],
  ["6 + 6 + 6, de 1,50", { ...base, ancho: 1.5 }],
];

export function compararC(e: Escalera, sujeta: boolean, h = 0.15): Comparacion[] {
  const [n1, n2, n3] = e.tabicas as [number, number, number];
  const t = 3 / (n1 + n2 + n3);
  const plantas = [{ id: "A", altura: null }, { id: "R2", altura: n3 * t }, { id: "R1", altura: n2 * t }, { id: "B", altura: n1 * t }];
  const m0 = { plantas: plantas.map((p) => (p.id[0] === "R" ? { ...p, tipo: "escalon" } : p)), materiales: [{ id: "H", tipo: "hormigon", fck: 25 }], secciones: [], pilares: [], casos: [{ id: "G", pesoPropio: true }, { id: "Q", accion: { tipo: "Q", psi: "uso-A" } }] } as unknown as ModeloFisico;
  const suelo = (planta: string): Losa => ({ id: `s${planta}`, planta, material: "H", espesor: 0.2, contorno: [[-9, -9], [9, -9], [9, 9], [-9, 9]] });
  const r = calcularEscalera({ ...m0, losas: [suelo("A"), suelo("B")] }, e);
  if (!r.ok) throw new Error(r.problemas.map((p) => p.mensaje).join("\n"));
  const p = r.valor.pisos[0]!;
  const px = plantaEscalera(e);
  const T = e.canto;
  const pt = (q: Vec2, planta?: string) => ({ x: q[0], y: q[1], ...(planta ? { planta } : {}) });
  const extremos = px.subidas.map((s): [Vec2, Vec2] => [s.origen, [s.origen[0] + s.largo * s.d[0], s.origen[1] + s.largo * s.d[1]]]);
  const cotas = ["B", "R1", "R2", "A"];
  const losas: Losa[] = [
    ...px.tramos.map((contorno, i): Losa => ({ id: `T${i + 1}`, planta: cotas[i + 1]!, material: "H", espesor: T, contorno, eje1: i === 1 ? 90 : 0, plano: [pt(extremos[i]![1]), pt(extremos[i]![0], cotas[i])] })),
    ...px.rellanos.map((contorno, i): Losa => ({ id: `M${i + 1}`, planta: cotas[i + 1]!, material: "H", espesor: T, contorno })),
  ];
  // En la malla cada tramo sube sus n tabicas en n − 1 huellas
  const k = (i: number) => Math.hypot(1, (e.tabicas[i]! * t) / px.subidas[i]!.largo);
  const [qt, qm] = [suma(p.porM2.tramo), suma(p.porM2.rellano)];
  const cargas = losas.map((l, i): CargaFisica => ({ tipo: "superficie", id: `c${l.id}`, caso: "G", planta: l.planta, losa: l.id, q: [0, 0, -(l.plano ? qt - 25 * T * k(i) : qm - 25 * T)], ...(l.plano ? { medida: "proyeccion" as const } : {}) }));
  const V = (x: boolean, y: boolean, z: boolean) => [x, y, z, false, false, false] as unknown as ApoyoLineal["coartados"];
  const apoyos = p.franjas.flatMap((g) => g.apoyos.map((a, i) => ({ id: `${g.id}${a.tipo}${a.rellano ?? ""}`, a, R: suma(g.reacciones.map((y) => y[i]!)) * g.ancho })));
  const malla: ModeloFisico = {
    ...m0,
    plantas: plantas.map((y) => ({ ...y, tipo: "planta", diafragma: "ninguno" })) as ModeloFisico["plantas"],
    losas, cargas,
    apoyosLineales: apoyos.map(({ id, a }): ApoyoLineal => ({ id, planta: a.tipo === "abajo" ? "B" : a.tipo === "arriba" ? "A" : cotas[a.rellano! + 1]!, puntos: a.linea, coartados: a.tipo === "abajo" || (sujeta && a.tipo === "arriba") ? V(true, true, true) : a.tipo === "arriba" ? V(false, true, true) : V(false, false, true) })),
  };
  const c = compilar(malla, { tamanoMalla: h });
  if (!c.valido) throw new Error(c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje).join("\n"));
  const res = calcular(c.modelo);
  if (!res.valido) throw new Error(res.diagnosticos.map((d) => d.mensaje).join("\n"));
  const q = new Consultas(malla, c, res.casos, { tamanoMalla: h }, res.modal);
  const R = (id: string, j = 2) => {
    const y = q.reacciones(id);
    return y.valido ? (y.valor as unknown as { resultante: ArrayLike<number> }).resultante[j]! : NaN;
  };
  // El mayor momento de una losa a lo largo de su tramo, medio en su ancho
  const M = (losa: string, dir: 1 | 2, cara: "inferior" | "superior") => {
    const fr = q.franjas(losa);
    if (!fr.valido) return NaN;
    const por = new Map<number, number[]>();
    for (const y of fr.valor.filter((y) => y.direccion === dir)) {
      const a = q.armadoFranja(y.id, [[1, 0]]);
      if (a.valido) a.valor.forEach((z, i) => (por.get(i) ?? por.set(i, []).get(i)!).push(Math.abs((z as unknown as Record<string, number>)[cara] ?? 0)));
    }
    return Math.max(0, ...[...por.values()].map((v) => suma(v) / v.length));
  };
  const s: Comparacion[] = [];
  const caso = `${e.tabicas.join(" + ")}${sujeta ? ", sujeta" : ""}`;
  const fila = (que: string, viga: number, m: number) => s.push({ caso, que, viga, malla: m });
  const Mviga = p.franjas.map((g) => Math.max(...estacionesViga(g.viga, 0.02).map((x) => suma([0, 1, 2].map((i) => momento(g.viga, i, x))))));
  if (sujeta) {
    fila("tiro horizontal, kN", suma(tiroSujeta(p)), Math.hypot(R("3arriba", 0), R("3arriba", 1)));
    fila("momento, el mayor", Math.max(...Mviga), Math.max(M("T1", 1, "inferior"), M("T2", 1, "inferior"), M("T3", 1, "inferior")));
  } else {
    fila("arranque, kN", apoyos[0]!.R, R("1abajo"));
    fila("llegada, kN", apoyos.find((a) => a.id === "3arriba")!.R, R("3arriba"));
    for (const j of [0, 1]) {
      const suyos = apoyos.filter((a) => a.a.rellano === j);
      fila(`rellano ${j + 1}, kN`, suma(suyos.map((a) => a.R)), suma(suyos.map((a) => R(a.id))));
      for (const a of suyos) fila(`  ${a.id.startsWith("2") ? "en el costado" : "en el fondo"}`, a.R, R(a.id));
    }
    ["1", "2", "3"].forEach((n, i) => fila(`momento del tramo ${n}`, Mviga[i]!, M(`T${n}`, 1, "inferior")));
    for (const j of [1, 2]) fila(`momento en el rellano ${j}`, Math.max(...Mviga), Math.max(M(`M${j}`, 1, "inferior"), M(`M${j}`, 2, "inferior")));
  }
  // Lo que se pide arriba donde un tramo llega a un rellano (`src/comprobaciones/escaleras.ts`)
  [1, 2, 3].forEach((n, i) => fila(`de arriba, tramo ${n}`, (qt * Math.max(e.ancho, px.subidas[i]!.largo) ** 2) / 8, M(`T${n}`, 1, "superior")));
  return s;
}

if (import.meta.main) {
  await iniciarNucleo(readFileSync(join(import.meta.dirname, "..", "..", "src", "nucleo", "pkg", "nucleo_bg.wasm")));
  console.log("Escaleras en C que suben 3,00 m, con losa de 16 cm. G + Q. kN y kN·m por metro de ancho.");
  console.log("Viga: lo que da el programa. Malla: láminas con h = 0,15; el momento, el mayor de cada tramo, medio en su ancho.");
  for (const [nombre, e] of CASOS_C)
    for (const sujeta of [false, true]) {
      console.log(`\n${nombre}${sujeta ? ", sujeta en los dos forjados" : ""}`);
      const f = (y: number) => y.toFixed(1).padStart(6);
      for (const x of compararC(e, sujeta)) console.log(`  ${x.que.padEnd(28)} viga ${f(x.viga)}   malla ${f(x.malla)}   ${x.malla > 1 ? `${f(100 * (x.viga / x.malla - 1))} %` : ""}`);
    }
}
