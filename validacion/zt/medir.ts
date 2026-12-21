/**
 * ZT2 (`docs/fem3d/comprobaciones.md` §8.49): cuánto distorsiona que los muros sigan empotrados
 * cuando las zapatas aisladas se apoyan en el terreno. Antes de tocar el compilador: el modelo con las zapatas
 * aisladas (`modeloCalculo`) y, en los nudos de la base de los muros con corrida, sobre el modelo analítico, un
 * muelle 6×6 con el balasto de su franja de zapata (asiento, giro y excentricidad).
 *
 *   bun validacion/zt/medir.ts nucleo|muestrario
 */
import { readFileSync } from "node:fs";
import { modeloCalculo } from "../../src/agente/cimentacionCalculo.ts";
import { compilar } from "../../src/compilador/compilar.ts";
import { Consultas } from "../../src/compilador/consultas.ts";
import { plantaCorridaDetalle } from "../../src/comprobaciones/plantaCorrida.ts";
import { calcular } from "../../src/motor/calcular.ts";
import { iniciar, leer } from "./comun.ts";

await iniciar();
const nombre = process.argv[2] ?? "nucleo";
const p = leer(nombre);
const armado = JSON.parse(readFileSync(`${import.meta.dirname}/${nombre}.armado.json`, "utf8"));
type V = "empotrado" | "zt" | "todo";

function caso(v: V, k: number) {
  const mc = modeloCalculo({ ...p, armado }, v === "empotrado" ? null : k);
  const c = compilar(mc.modelo, p.opciones ?? {});
  if (!c.valido) throw new Error(JSON.stringify(c.diagnosticos.filter((d) => d.severidad === "error")));
  const M = c.modelo as any;
  if (v === "todo") {
    M.muelles = [...(M.muelles ?? [])];
    M.apoyos = [...M.apoyos];
    for (const w of p.modelo.muros) {
      const z = armado.zapatasCorridas[w.id];
      const vu = w.puntos.slice(1).map((_: unknown, i: number) => (z.comun ? [0, 0] : [z.tramos?.[i + 1]?.vueloIzquierda ?? z.vueloIzquierda, z.tramos?.[i + 1]?.vueloDerecha ?? z.vueloDerecha]));
      const pl = plantaCorridaDetalle(w.puntos, w.espesor, vu);
      const nudos = new Set<number>();
      let zb = Infinity;
      for (const i of c.mapeo.muros![w.id]!) for (const n of M.laminas[i].nudos) zb = Math.min(zb, M.nudos[n].z);
      for (const i of c.mapeo.muros![w.id]!) for (const n of M.laminas[i].nudos) if (Math.abs(M.nudos[n].z - zb) < 1e-9) nudos.add(n);
      if (z.comun) {
        // La común, como sólido rígido (como se comprueba): los nudos de la base, enlazados, y su rectángulo en un muelle
        const xs = w.puntos.map((q: number[]) => q[0]!), ys = w.puntos.map((q: number[]) => q[1]!);
        const e = w.espesor / 2 + z.comun.vuelo;
        const [x0, x1, y0, y1] = [Math.min(...xs) - e, Math.max(...xs) + e, Math.min(...ys) - e, Math.max(...ys) + e];
        const [maestro, ...esclavos] = [...nudos].sort((a, b) => a - b);
        const P = M.nudos[maestro!];
        const [A, dx, dy] = [(x1 - x0) * (y1 - y0), (x0 + x1) / 2 - P.x, (y0 + y1) / 2 - P.y];
        const [Ixx, Iyy, Ixy] = [A * ((y1 - y0) ** 2 / 12 + dy * dy), A * ((x1 - x0) ** 2 / 12 + dx * dx), A * dx * dy];
        const m = new Array(36).fill(0);
        const pon = (i: number, j: number, v: number) => (m[6 * i + j] = m[6 * j + i] = k * v);
        pon(2, 2, A), pon(2, 3, A * dy), pon(2, 4, -A * dx), pon(3, 3, Ixx), pon(4, 4, Iyy), pon(3, 4, -Ixy);
        M.apoyos = M.apoyos.filter((x: any) => !nudos.has(x.nudo));
        M.apoyos.push({ nudo: maestro, coartados: [true, true, false, false, false, true] });
        M.muelles.push({ id: `t${w.id}`, nudos: [maestro], k: m });
        M.restricciones = [...(M.restricciones ?? []), { id: `zk:${w.id}`, tipo: "enlace-rigido", maestro, esclavos }];
        (c.mapeo as any).restricciones = [...c.mapeo.restricciones, { planta: w.desde }];
        continue;
      }
      const K = new Map<number, number[]>();
      w.puntos.slice(1).forEach((B: number[], i: number) => {
        const A = w.puntos[i];
        const L = Math.hypot(B[0]! - A[0], B[1]! - A[1]);
        const u = [(B[0]! - A[0]) / L, (B[1]! - A[1]) / L];
        const linea = [...nudos].map((n) => ({ n, s: (M.nudos[n].x - A[0]) * u[0]! + (M.nudos[n].y - A[1]) * u[1]!, d: Math.abs((M.nudos[n].x - A[0]) * u[1]! - (M.nudos[n].y - A[1]) * u[0]!) })).filter((x) => x.d < 0.02 && x.s > -0.02 && x.s < L + 0.02).sort((a, b) => a.s - b.s);
        // La franja, por puntos (5 cm): cada uno, a los dos nudos entre los que cae
        const q = pl.trozos[i]!;
        const [y0, y1] = [-(w.espesor / 2 + vu[i][0]), w.espesor / 2 + vu[i][1]];
        const dentro = (P: number[]) => { let r = false; for (let a = 0, b = q.length - 1; a < q.length; b = a++) { const [X, Y] = [q[a]!, q[b]!]; if (X[1] > P[1]! !== Y[1] > P[1]! && P[0]! < ((Y[0] - X[0]) * (P[1]! - X[1])) / (Y[1] - X[1]) + X[0]) r = !r; } return r; };
        const [ns, nn] = [Math.round((L + 4) / 0.05), 24];
        for (let a = 0; a < ns; a++) for (let b = 0; b < nn; b++) {
          const s = -2 + ((a + 0.5) * (L + 4)) / ns, y = y0 + ((b + 0.5) * (y1 - y0)) / nn;
          const P = [A[0] + s * u[0]! + y * u[1]!, A[1] + s * u[1]! - y * u[0]!];
          if (!dentro(P)) continue;
          const dA = (((L + 4) / ns) * (y1 - y0)) / nn;
          const sc = Math.max(linea[0]!.s, Math.min(linea[linea.length - 1]!.s, s));
          let j = 0;
          while (j < linea.length - 2 && linea[j + 1]!.s < sc) j++;
          const t = (sc - linea[j]!.s) / (linea[j + 1]!.s - linea[j]!.s);
          for (const [nd, f] of [[linea[j]!.n, 1 - t], [linea[j + 1]!.n, t]] as const) {
            // v = [uz, rx, ry] del punto: brazo a través (y) y, fuera del tramo, también a lo largo
            const e = s - sc;
            const [dx, dy] = [e * u[0]! + y * u[1]!, e * u[1]! - y * u[0]!];
            const v = [0, 0, 1, dy, -dx, 0];
            const m = K.get(nd) ?? new Array(36).fill(0);
            for (let g = 0; g < 6; g++) for (let h = 0; h < 6; h++) m[6 * g + h] += k * f * dA * v[g]! * v[h]!;
            K.set(nd, m);
          }
        }
      });
      const art = w.base === "articulado";
      for (const n of nudos) {
        const m = K.get(n) ?? new Array(36).fill(0);
        const i = M.apoyos.findIndex((x: any) => x.nudo === n);
        M.apoyos[i] = { nudo: n, coartados: [true, true, false, false, false, false] };
        if (art) {
          // La zapata gira libre bajo el muro: su rigidez vertical, sin sus giros (condensada)
          const [a, b, c2, d, e, f] = [m[14], m[15], m[16], m[21], m[22], m[28]];
          const det = d * f - e * e;
          const kz = det > 1e-9 * d * f ? a - (b * (f * b - e * c2) + c2 * (d * c2 - e * b)) / det : a - (b * b + c2 * c2) / (d + f);
          M.muelles.push({ id: `t${n}`, nudos: [n], k: [0, 0, kz, 0, 0, 0] });
        } else M.muelles.push({ id: `t${n}`, nudos: [n], k: m });
      }
    }
  }
  const r = calcular(M);
  if (!r.valido) throw new Error(r.diagnosticos.map((d) => d.mensaje).join("\n"));
  const q = new Consultas(mc.modelo, c, r.casos, p.opciones ?? {}, r.modal);
  const grav = q.fisico.casos.map((x, i) => [x, i] as const).filter(([x]) => x.accion?.tipo === "G" || x.accion?.tipo === "Q").map(([, i]) => i);
  const N = (id: string) => { const R = q.reacciones(id); return R.valido ? grav.reduce((s, i) => s + R.valor.resultante[6 * i + 2]!, 0) : NaN; };
  const o: Record<string, number> = {};
  for (const x of q.objetosReaccion()) o[x.id.replace(/^Z-/, "")] = N(x.id);
  // El asiento mayor bajo los muros y su momento de base (N, M por metro) en G + Q
  const muros = Object.fromEntries(p.modelo.muros.map((w: any) => {
    const pb = q.perfilBaseMuro(w.id);
    if (!pb.valido) return [w.id, null];
    let [mm, ma] = [0, 0];
    for (const t of pb.valor) { const L = t.tributaria.reduce((a, b) => a + b, 0); let s = 0; t.porMetro.forEach((x, j) => { const m = grav.reduce((y, i) => y + x[6 * i + 4]!, 0); mm = Math.max(mm, Math.abs(m)); s += m * t.tributaria[j]!; }); ma = Math.max(ma, Math.abs(s / L)); }
    return [w.id, { maximo: mm, medio: ma }];
  }));
  let wmin = 0;
  const maxW = (ids: Iterable<number>) => { let w = 0; for (const n of ids) w = Math.min(w, grav.reduce((s, i) => s + r.casos[i]!.u[6 * n + 2]!, 0)); return w; };
  wmin = maxW(M.nudos.keys());
  return { o, muros, wmin, periodos: (r.modal?.modos ?? []).slice(0, 3).map((x: any) => x.periodo), ec: (r as any).estadisticas };
}
const res = { empotrado: caso("empotrado", 0), ...Object.fromEntries([15000, 45000].flatMap((k) => [[`zt ${k}`, caso("zt", k)], [`todo ${k}`, caso("todo", k)]])) } as Record<string, ReturnType<typeof caso>>;
const cols = Object.keys(res);
const f = (x: number, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : "—").padStart(12);
console.log(`${nombre}: axil en la base con G + Q característicos, kN`);
console.log("".padEnd(12) + cols.map((c) => c.padStart(12)).join(""));
const ids = [...new Set(cols.flatMap((c) => Object.keys(res[c]!.o)))];
for (const id of ids) console.log(id.padEnd(12) + cols.map((c) => f(res[c]!.o[id]!)).join(""));
console.log("suma".padEnd(12) + cols.map((c) => f(Object.values(res[c]!.o).reduce((a, b) => a + b, 0))).join(""));
for (const w of p.modelo.muros) for (const y of ["maximo", "medio"] as const) console.log(`M ${w.id} ${y}`.slice(0, 18).padEnd(18) + cols.map((c) => f((res[c]!.muros as any)[w.id]?.[y] ?? NaN, 1)).join(""));
console.log("uz mín, mm".padEnd(12) + cols.map((c) => f(res[c]!.wmin * 1000, 1)).join(""));
console.log("T1, s".padEnd(12) + cols.map((c) => f(res[c]!.periodos[0] ?? NaN, 3)).join(""));
console.log("ecuaciones".padEnd(12) + cols.map((c) => f(res[c]!.ec.ecuaciones)).join(""));
