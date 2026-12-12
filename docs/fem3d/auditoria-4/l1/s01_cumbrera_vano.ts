/**
 * L1 · s01: la cumbrera a mitad de vano (no sobre una fila de pilares), con vigas que la cruzan.
 * ¿Tiene la viga un nudo en la cumbrera? ¿Va cada barra de viga en el plano de la losa que la cubre?
 *
 * Modelo: pilares en x = 0 y 8 (y = 0, 5, 10); dos faldones que se cortan en x = 4 (cumbrera, sin viga
 * ni pilares debajo); vigas VX de alero a alero (cruzan la cumbrera) y VY en los aleros.
 */
import type { ModeloFisico, Vec2, Losa } from "../../../../src/compilador/fisico.ts";
import { alabeo, calc, comp, diag, errores, fmt, nucleo, OP, reacciones } from "./comun.ts";

await nucleo();

const e = 0.15;
const [Lx, Ly, xc] = [8, 10, 4];
const H = 3;

export function modelo(p: number, o: { vigas?: boolean; union?: "cara" | "eje"; xc?: number; vigaCumbrera?: boolean } = {}): ModeloFisico {
  const c = o.xc ?? xc;
  const ys = [0, 5, 10];
  const losa = (id: string, x0: number, x1: number, plano: Losa["plano"]): Losa => ({
    id,
    planta: "N1",
    material: "H",
    espesor: 0.25,
    contorno: [[x0, -e], [x1, -e], [x1, Ly + e], [x0, Ly + e]] as Vec2[],
    ...(p ? { plano } : {}),
  });
  return {
    plantas: [{ id: "N1", altura: null }, { id: "N0", altura: H }],
    materiales: [{ id: "H", tipo: "hormigon", fck: 25 }],
    secciones: [
      { id: "p", material: "H", forma: "rectangular", b: 0.3, h: 0.3 },
      { id: "v", material: "H", forma: "rectangular", b: 0.3, h: 0.5 },
    ],
    pilares: ys.flatMap((y, j) => [0, Lx].map((x, i) => ({ id: `P${2 * j + i + 1}`, x, y, desde: "N0", hasta: "N1", seccion: "p" }))),
    ...(o.vigas
      ? {
          vigas: [
            ...ys.map((y, i) => ({ id: `VX${i}`, planta: "N1", puntos: [[0, y], [Lx, y]] as Vec2[], seccion: "v" })),
            ...[0, Lx].map((x, i) => ({ id: `VY${i}`, planta: "N1", puntos: [[x, 0], [x, Ly]] as Vec2[], seccion: "v" })),
            ...(o.vigaCumbrera ? [{ id: "VC", planta: "N1", puntos: [[c, 0], [c, Ly]] as Vec2[], seccion: "v" }] : []),
          ],
        }
      : {}),
    losas: [losa("A", -e, c, [{ x: 0, y: 0 }, { x: c, y: 0, dz: p * c }]), losa("B", c, Lx + e, [{ x: Lx, y: 0 }, { x: c, y: 0, dz: p * c }])],
    casos: [{ id: "G", pesoPropio: true }],
    cargas: [],
  };
}

const zPlano = (p: number, x: number, c = xc) => H + p * (x <= c ? x : c - ((x - c) * c) / (Lx - c));

if (import.meta.main) {
  console.log("s01 · cumbrera a mitad de vano (x = 4), vigas VX de x = 0 a 8 que la cruzan\n");
  for (const [nombre, o] of [
    ["sin vigas", {}],
    ["vigas, unión por la cara (por defecto)", { vigas: true }],
    ["vigas, unión por el eje", { vigas: true, union: "eje" }],
    ["vigas y viga de cumbrera", { vigas: true, vigaCumbrera: true }],
    ["cumbrera en x = 3 (asimétrica), vigas", { vigas: true, xc: 3 }],
  ] as [string, Parameters<typeof modelo>[1]][]) {
    for (const p of [0.3, 0.6]) {
      const r = comp(modelo(p, o), { ...OP, ...(o?.union ? { unionLosaViga: o.union } : {}) });
      console.log(`— ${nombre}, p = ${p}: ${r.valido ? "compila" : "NO compila"} · ${diag(r)}`);
      if (!r.valido) {
        console.log("    " + errores(r));
        continue;
      }
      const m = r.modelo;
      const c = o?.xc ?? xc;
      // Nudos de las losas: en su plano
      let peorLam = 0;
      let peorAlabeo = 0;
      m.laminas!.forEach((l, i) => {
        peorAlabeo = Math.max(peorAlabeo, alabeo(m, i));
        for (const n of l.nudos) peorLam = Math.max(peorLam, Math.abs(m.nudos[n]!.z - zPlano(p, m.nudos[n]!.x, c)));
      });
      // Barras de las vigas: extremos del tramo flexible y punto medio frente al plano
      let peorViga = 0;
      let dondeViga = "";
      let cruzan = 0;
      m.barras!.forEach((b, i) => {
        const mb = r.mapeo.barras[i]!;
        if (mb.tipo !== "viga") return;
        const [ni, nj] = [m.nudos[b.nudos[0]]!, m.nudos[b.nudos[1]]!];
        const di = b.offsets?.i ?? [0, 0, 0];
        const dj = b.offsets?.j ?? [0, 0, 0];
        const Pi = [ni.x + di[0], ni.y + di[1], ni.z + di[2]];
        const Pj = [nj.x + dj[0], nj.y + dj[1], nj.z + dj[2]];
        if ((Pi[0]! - c) * (Pj[0]! - c) < -1e-9) cruzan++;
        for (const t of [0, 0.5, 1]) {
          const x = Pi[0]! + t * (Pj[0]! - Pi[0]!);
          const z = Pi[2]! + t * (Pj[2]! - Pi[2]!);
          const d = Math.abs(z - zPlano(p, x, c));
          if (d > peorViga) {
            peorViga = d;
            dondeViga = `${mb.pieza} en x = ${fmt(x, 3)} (z = ${fmt(z, 4)}, plano ${fmt(zPlano(p, x, c), 4)})`;
          }
        }
      });
      const res = calc(m);
      const R = res.valido ? reacciones(m, res.casos[0]!) : [];
      console.log(
        `    nudos de lámina fuera de su plano: ${peorLam.toExponential(1)} m · alabeo máx.: ${peorAlabeo.toExponential(1)} m · barras de viga que cruzan la cumbrera sin nudo: ${cruzan}` +
          `\n    eje de las vigas fuera del plano de la losa, máx.: ${peorViga.toExponential(2)} m${peorViga > 1e-6 ? ` en ${dondeViga}` : ""}` +
          `\n    cálculo: ${res.valido ? `válido, ΣFz = ${fmt(R[2]!, 3)} kN` : `NO válido (${res.diagnosticos})`}`,
      );
    }
  }
}
