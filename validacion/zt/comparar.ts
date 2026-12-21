/**
 * ZT2: la zapata corrida como muelles bajo los nudos de la base del muro (`muelles`, sección rígida: asiento,
 * giro y excentricidad por metro) frente a la losa de cimentación mallada (`losa`, con su contorno), y frente a
 * los muros empotrados. Medianera de 9 m con un forjado arriba y empuje, y el núcleo.
 *
 *   bun validacion/zt/comparar.ts
 */
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import type { ModeloFisico, OpcionesCompilacion, Vec2 } from "../../src/compilador/fisico.ts";
import { plantaCorrida } from "../../src/comprobaciones/plantaCorrida.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { medianera } from "../mu/modelosCorrida.ts";
import { readFileSync } from "node:fs";
import { iniciar, leer } from "./comun.ts";

await iniciar();
type Vuelos = readonly (readonly [number, number])[];

/** Muelles 6×6 en los nudos de la base de un muro (la integral de su franja, por puntos de 5 cm). */
export function conMuelles(M: any, mapeo: any, w: any, vu: Vuelos, k: number) {
  const pl = plantaCorrida(w.puntos, w.espesor, vu);
  const base = new Set<number>();
  let zb = Infinity;
  for (const i of mapeo.muros[w.id]) for (const n of M.laminas[i].nudos) zb = Math.min(zb, M.nudos[n].z);
  for (const i of mapeo.muros[w.id]) for (const n of M.laminas[i].nudos) if (Math.abs(M.nudos[n].z - zb) < 1e-9) base.add(n);
  const K = new Map<number, number[]>([...base].map((n) => [n, new Array(36).fill(0)]));
  w.puntos.slice(1).forEach((B: Vec2, i: number) => {
    const A = w.puntos[i] as Vec2;
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L] as const;
    const ln = [...base].map((n) => ({ n, s: (M.nudos[n].x - A[0]) * u[0] + (M.nudos[n].y - A[1]) * u[1], d: Math.abs((M.nudos[n].x - A[0]) * u[1] - (M.nudos[n].y - A[1]) * u[0]) })).filter((x) => x.d < 0.02 && x.s > -0.02 && x.s < L + 0.02).sort((a, b) => a.s - b.s);
    const q = pl.trozos[i]!;
    const [y0, y1] = [-(w.espesor / 2 + vu[i]![0]), w.espesor / 2 + vu[i]![1]];
    const [ns, nn] = [Math.round((L + 4) / 0.05), 40];
    for (let a = 0; a < ns; a++) for (let b = 0; b < nn; b++) {
      const s = -2 + ((a + 0.5) * (L + 4)) / ns, y = y0 + ((b + 0.5) * (y1 - y0)) / nn;
      const P = [A[0] + s * u[0] + y * u[1], A[1] + s * u[1] - y * u[0]];
      let r = false;
      for (let g = 0, h = q.length - 1; g < q.length; h = g++) if (q[g]![1] > P[1]! !== q[h]![1] > P[1]! && P[0]! < ((q[h]![0] - q[g]![0]) * (P[1]! - q[g]![1])) / (q[h]![1] - q[g]![1]) + q[g]![0]) r = !r;
      if (!r) continue;
      const dA = (((L + 4) / ns) * (y1 - y0)) / nn;
      const sc = Math.max(ln[0]!.s, Math.min(ln[ln.length - 1]!.s, s));
      let j = 0;
      while (j < ln.length - 2 && ln[j + 1]!.s < sc) j++;
      const t = (sc - ln[j]!.s) / (ln[j + 1]!.s - ln[j]!.s);
      const e = s - sc;
      const v = [0, 0, 1, e * u[1] - y * u[0], -(e * u[0] + y * u[1]), 0];
      for (const [nd, f] of [[ln[j]!.n, 1 - t], [ln[j + 1]!.n, t]] as const) for (let g = 0; g < 6; g++) for (let h = 0; h < 6; h++) K.get(nd)![6 * g + h]! += k * f * dA * v[g]! * v[h]!;
    }
  });
  M.muelles = [...(M.muelles ?? []), ...[...K].map(([n, m]) => ({ id: `t${n}`, nudos: [n], k: m }))];
  M.apoyos = M.apoyos.map((x: any) => (base.has(x.nudo) ? { nudo: x.nudo, coartados: [true, true, false, false, false, false] } : x));
}

function medir(titulo: string, f: ModeloFisico, muro: string, vu: Vuelos, h: number, k: number, modo: string) {
  const w = f.muros!.find((x) => x.id === muro)!;
  let m = f;
  const op: OpcionesCompilacion = {};
  if (modo.startsWith("losa")) {
    const pl = plantaCorrida(w.puntos, w.espesor, vu);
    const { base: _, ...resto } = w;
    m = { ...f, muros: [resto], losas: [...(f.losas ?? []), { id: "ZK", planta: w.desde, contorno: pl.anillos[0]!, ...(pl.anillos[1] ? { huecos: [pl.anillos[1]] } : {}), espesor: h, material: w.material, pp: 0, cimentacion: { balasto: k } }] };
    op.mallaCimentacion = Number(modo.slice(5));
  }
  const c = compilar(m, op);
  if (!c.valido) return console.log(titulo, modo, "no compila:", c.diagnosticos.filter((d) => d.severidad === "error").map((d) => d.mensaje.slice(0, 160)).join("; "));
  if (modo === "muelles") conMuelles(c.modelo, c.mapeo, w, vu, k);
  const r = calcular(c.modelo);
  if (!r.valido) return console.log(titulo, modo, "mal", r.diagnosticos.map((d) => d.mensaje));
  const q = new Consultas(m, c, r.casos, op, r.modal);
  const g = q.fisico.casos.map((x, i) => [x, i] as const).filter(([x]) => x.accion?.tipo === "G" || x.accion?.tipo === "Q").map(([, i]) => i);
  const pb = q.perfilBaseMuro(muro);
  if (!pb.valido) throw new Error("perfil");
  const med = (t: (typeof pb.valor)[number], a: number, sg: number) => (sg * t.porMetro.reduce((s, x, j) => s + g.reduce((y, i) => y + x[6 * i + a]!, 0) * t.tributaria[j]!, 0)) / t.tributaria.reduce((x, y) => x + y, 0);
  const uz = pb.valor.map((t) => { const [n] = c.modelo.nudos.map((_, i) => i).filter((i) => { const A = w.puntos[t.tramo]!, B = w.puntos[t.tramo + 1]!; return Math.abs(c.modelo.nudos[i]!.z - t.z) < 1e-9 && Math.hypot(c.modelo.nudos[i]!.x - (A[0] + B[0]) / 2, c.modelo.nudos[i]!.y - (A[1] + B[1]) / 2) < 0.4; }); return n === undefined ? NaN : 1000 * g.reduce((s, i) => s + r.casos[i]!.u[6 * n + 2]!, 0); });
  console.log(`${titulo.padEnd(34)} ${modo.padEnd(10)} ec ${String((r as any).estadisticas.ecuaciones).padStart(6)}  N ${pb.valor.map((t) => med(t, 0, -1).toFixed(1))} kN/m  M ${pb.valor.map((t) => med(t, 4, 1).toFixed(2))} kN·m/m  H ${pb.valor.map((t) => med(t, 2, 1).toFixed(2))} kN/m  uz ${uz.map((x) => x.toFixed(2))} mm`);
}

const f = medianera();
const w = f.muros![0]!;
console.log("medianera:", JSON.stringify({ muro: w, plantas: f.plantas }));
for (const [vu, h] of [[[[0, 0.3]], 0.4], [[[0, 1.1]], 0.55]] as [Vuelos, number][]) for (const k of [15000, 45000]) {
  const t = `medianera 0+${vu[0]![1]}×${h}, k ${k}`;
  for (const modo of ["empotrado", "muelles", "losa 4", "losa 8", "losa 16"]) medir(t, f, w.id, vu, h, k, modo);
}

// El núcleo de la app: una corrida cerrada que pasa bajo una puerta; sus pilares, empotrados
{
  const p = leer("nucleo");
  const z = JSON.parse(readFileSync(`${import.meta.dirname}/nucleo.armado.json`, "utf8")).zapatasCorridas.NUCLEO;
  const { acciones: _, ...m } = p.modelo;
  const vu = [1, 2, 3, 4].map((i) => [z.tramos[i].vueloIzquierda, z.tramos[i].vueloDerecha] as const);
  for (const modo of ["empotrado", "muelles", "losa 4", "losa 8"]) medir(`núcleo ×${z.h}, k 15000`, m, "NUCLEO", vu, z.h, 15000, modo);
  // Y sin la puerta
  const sin = { ...m, muros: m.muros.map((x: any) => ({ ...x, huecos: [] })) };
  for (const modo of ["empotrado", "muelles", "losa 4", "losa 8"]) medir("núcleo sin la puerta", sin, "NUCLEO", vu, z.h, 15000, modo);
}
